const express = require('express');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');
const firebaseAdmin = require('../firebaseAdmin');

const router = express.Router();

// Admin middleware
router.use(auth, (req, res, next) => {
  if (req.user.role !== 'Admin') return res.status(403).json({ error: 'admin only' });
  next();
});

router.get('/users', async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, phone: true, photoURL: true, isVerified: true, isActive: true, createdAt: true },
    });
    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

router.patch('/users/:id/role', async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;
  try {
    const allowed = ['Student', 'Tutor', 'Admin'];
    if (!allowed.includes(role)) return res.status(400).json({ error: 'invalid role' });
    const user = await prisma.user.update({
      where: { id },
      data: { role },
      select: { id: true, email: true, role: true },
    });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

router.delete('/users/:id', async (req, res) => {
  const { id } = req.params;
  try {
    // Fetch user to retrieve firebaseUid if present
    const user = await prisma.user.findUnique({ where: { id } });
    if (user && user.firebaseUid && firebaseAdmin) {
      try {
        await firebaseAdmin.auth().deleteUser(user.firebaseUid);
      } catch (fbErr) {
        console.warn('Failed to delete user from Firebase:', fbErr);
        // continue to delete from DB even if Firebase fails
      }
    }
    await prisma.user.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Admin: update tuition status
router.patch('/tuitions/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    const allowed = ['Pending', 'Approved', 'Assigned', 'Rejected'];
    if (!allowed.includes(status)) return res.status(400).json({ error: 'invalid status' });
    const tuition = await prisma.tuition.update({ where: { id }, data: { status } });
    res.json(tuition);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Admin stats
router.get('/stats', async (req, res) => {
  try {
    const totalUsers = await prisma.user.count();
    const totalStudents = await prisma.user.count({ where: { role: 'Student' } });
    const totalTutors = await prisma.user.count({ where: { role: 'Tutor' } });
    const totalTuitions = await prisma.tuition.count();
    const pendingTuitions = await prisma.tuition.count({ where: { status: 'Pending' } });
    const totalTransactions = await prisma.transaction.count();
    const financials = await prisma.transaction.aggregate({
      _sum: { amount: true, siteRevenue: true },
    });
    res.json({
      totalUsers,
      totalStudents,
      totalTutors,
      totalTuitions,
      pendingTuitions,
      totalTransactions,
      totalVolume: financials._sum.amount || 0,
      totalRevenue: financials._sum.siteRevenue || 0,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Admin payments listing
router.get('/payments', async (req, res) => {
  try {
    const transactions = await prisma.transaction.findMany({
      orderBy: { timestamp: 'desc' },
      take: 50,
    });
    const populated = await Promise.all(
      transactions.map(async (t) => {
        const student = await prisma.user.findUnique({
          where: { id: t.studentId },
          select: { id: true, name: true, email: true },
        });
        const tutor = await prisma.user.findUnique({
          where: { id: t.tutorId },
          select: { id: true, name: true, email: true },
        });
        return {
          ...t,
          studentId: student,
          tutorId: tutor,
          date: t.timestamp,
          transactionId: t.paymentId,
          status: 'Completed',
        };
      })
    );
    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Admin tuitions list
router.get('/tuitions', async (req, res) => {
  try {
    const tuitions = await prisma.tuition.findMany({ orderBy: { createdAt: 'desc' } });
    const populated = await Promise.all(
      tuitions.map(async (t) => ({
        ...t,
        student: await prisma.user.findUnique({ where: { id: t.studentId } }),
      }))
    );
    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

module.exports = router;
