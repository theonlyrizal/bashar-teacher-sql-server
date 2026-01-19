const Stripe = require('stripe');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');

const stripe = Stripe(process.env.STRIPE_SECRET || '');

// Create a checkout session for a specific application (student pays)
async function createSession(req, res) {
  const { applicationId, salary } = req.body;
  if (!applicationId) return res.status(400).json({ error: 'applicationId required' });
  try {
    const application = await prisma.tutorApplication.findUnique({ where: { id: applicationId } });
    if (!application) return res.status(404).json({ error: 'application not found' });
    const tuition = await prisma.tuition.findUnique({ where: { id: application.tuitionId } });
    if (!tuition) return res.status(404).json({ error: 'tuition not found' });

    const amount = salary || application.expectedSalary || tuition.price || 0;
    const amountCents = Math.round(amount * 100);

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      customer_email: req.user.email,
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `Tuition: ${tuition.subject || 'Session'}`,
              ...(tuition.description ? { description: tuition.description } : {}),
            },
            unit_amount: amountCents,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      metadata: { applicationId: applicationId, studentId: req.user.userId },
      client_reference_id: req.user.userId,
      success_url: `${process.env.SUCCESS_URL || 'http://localhost:3000/payment/success'}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: process.env.CANCEL_URL || 'http://localhost:3000/payment/cancel',
    });

    res.json({ sessionId: session.id, url: session.url });
  } catch (err) {
    console.error(err);
    console.error('Stripe Create Session Error:', err);
    res.status(500).json({ error: 'server error', details: err.message });
  }
}

// Webhook handler: verify signature and perform fulfillment (idempotent)
async function webhookHandler(req, res) {
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET || '');
  } catch (err) {
    console.error('webhook signature failed', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const applicationId = session.metadata?.applicationId;
    const studentId = session.metadata?.studentId;

    // Idempotency: check if transaction already exists for this Stripe session
    const existingTx = await prisma.transaction.findFirst({ where: { paymentId: session.id } });
    if (existingTx) {
      console.log('Transaction already processed for', session.id);
      return res.json({ received: true });
    }

    if (!applicationId || !studentId) {
      console.warn('Missing metadata on session; skipping fulfillment');
      return res.json({ received: true });
    }

    try {
      const application = await prisma.tutorApplication.findUnique({
        where: { id: applicationId },
      });
      if (!application) {
        console.warn('Application not found for id', applicationId);
        return res.json({ received: true });
      }

      // Approve this application
      await prisma.tutorApplication.update({
        where: { id: applicationId },
        data: { status: 'Approved' },
      });

      // Reject other applications for the same tuition
      await prisma.tutorApplication.updateMany({
        where: { tuitionId: application.tuitionId, id: { not: applicationId } },
        data: { status: 'Rejected' },
      });

      // Assign tutor to tuition and set status to Assigned
      await prisma.tuition.update({
        where: { id: application.tuitionId },
        data: { tutorId: application.tutorId, status: 'Assigned' },
      });

      // Compute revenue split
      const feePercentage = parseInt(process.env.PLATFORM_FEE_PERCENTAGE || '0');
      const totalAmount = (session.amount_total || 0) / 100.0;
      const siteRevenue = totalAmount * (feePercentage / 100.0);
      const tutorPayment = totalAmount - siteRevenue;

      // Create transaction record
      await prisma.transaction.create({
        data: {
          paymentId: session.id,
          stripeData: session,
          tutorId: application.tutorId,
          studentId,
          applicationId,
          amount: totalAmount,
          siteRevenue,
          tutorPayment,
        },
      });

      // Save legacy-style payment record for reporting
      await prisma.payment.create({
        data: {
          userId: studentId,
          amount: totalAmount,
          currency: session.currency || 'usd',
          provider: 'stripe',
          providerPaymentId: session.id,
          status: 'Completed',
          metadata: session,
        },
      });
    } catch (dbErr) {
      console.error('Failed to process webhook fulfillment:', dbErr);
      return res.status(500).send('Internal Server Error');
    }
  }

  res.json({ received: true });
}

// Fallback: verify a session and perform fulfillment if webhook didn't
async function successFallback(req, res) {
  const { sessionId } = req.body;
  if (!sessionId) return res.status(400).json({ error: 'sessionId required' });
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid')
      return res.status(400).json({ error: 'Payment not completed' });

    // Delegate to webhook logic by constructing a mock event object
    req.body = session; // for compatibility if needed
    // Reuse webhook fulfillment logic
    // Note: webhookHandler expects raw body; here we perform similar operations directly
    const applicationId = session.metadata?.applicationId;
    const studentId = session.metadata?.studentId;
    const existingTx = await prisma.transaction.findFirst({ where: { paymentId: session.id } });
    if (existingTx) return res.json({ message: 'Payment verified and recorded (via webhook)' });

    if (!applicationId || !studentId) return res.json({ message: 'Missing metadata' });

    const application = await prisma.tutorApplication.findUnique({ where: { id: applicationId } });
    if (application) {
      await prisma.tutorApplication.update({
        where: { id: applicationId },
        data: { status: 'Approved' },
      });
      await prisma.tutorApplication.updateMany({
        where: { tuitionId: application.tuitionId, id: { not: applicationId } },
        data: { status: 'Rejected' },
      });
      await prisma.tuition.update({
        where: { id: application.tuitionId },
        data: { tutorId: application.tutorId, status: 'Assigned' },
      });
      const feePercentage = parseInt(process.env.PLATFORM_FEE_PERCENTAGE || '0');
      const totalAmount = (session.amount_total || 0) / 100.0;
      const siteRevenue = totalAmount * (feePercentage / 100.0);
      const tutorPayment = totalAmount - siteRevenue;
      await prisma.transaction.create({
        data: {
          paymentId: session.id,
          stripeData: session,
          tutorId: application.tutorId,
          studentId,
          applicationId,
          amount: totalAmount,
          siteRevenue,
          tutorPayment,
        },
      });
      await prisma.payment.create({
        data: {
          userId: studentId,
          amount: totalAmount,
          currency: session.currency || 'usd',
          provider: 'stripe',
          providerPaymentId: session.id,
          status: 'Completed',
          metadata: session,
        },
      });
      return res.json({ message: 'Payment verified and fulfilled directly.' });
    }
    return res.json({ message: 'Application not found for fulfillment.' });
  } catch (err) {
    console.error('Error in success fallback:', err);
    res.status(500).json({ error: 'server error' });
  }
}

// Student payments (transactions)
async function myPayments(req, res) {
  try {
    const studentId = req.user.userId;
    const transactions = await prisma.transaction.findMany({
      where: { studentId },
      orderBy: { timestamp: 'desc' },
    });

    const populated = await Promise.all(
      transactions.map(async (t) => {
        let tuition = null;
        if (t.applicationId) {
          const app = await prisma.tutorApplication.findUnique({
            where: { id: t.applicationId },
          });
          if (app && app.tuitionId) {
            tuition = await prisma.tuition.findUnique({
              where: { id: app.tuitionId },
            });
          }
        }
        return { ...t, tuition };
      })
    );

    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
}

// Tutor revenue
async function myRevenue(req, res) {
  try {
    const tutorId = req.user.userId;
    const transactions = await prisma.transaction.findMany({
      where: { tutorId },
      orderBy: { timestamp: 'desc' },
    });
    const sanitized = transactions.map((t) => ({
      id: t.id,
      paymentId: t.paymentId,
      date: t.timestamp,
      amount: t.tutorPayment,
    }));
    res.json(sanitized);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
}

module.exports = {
  router: require('express')
    .Router()
    .post('/create-checkout-session', auth, createSession)
    .post('/create-session', auth, createSession) // Keep both for compatibility
    .post('/success', auth, successFallback)
    .get('/my-payments', auth, myPayments)
    .get('/my-revenue', auth, myRevenue),
  webhookHandler,
};
