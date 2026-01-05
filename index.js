require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./src/routes/auth');
const tutionRoutes = require('./src/routes/tuitions');
const userRoutes = require('./src/routes/users');
const paymentRoutes = require('./src/routes/payments');
const applicationsRoutes = require('./src/routes/applications');
const adminRoutes = require('./src/routes/admin');
const uploadsRoutes = require('./src/routes/uploads');
const statsRoutes = require('./src/routes/stats');

const app = express();
app.use(cors());
// Mount webhook raw handler before JSON middleware (Stripe requires raw body)
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json' }),
  paymentRoutes.webhookHandler
);

app.use(express.json());

// Public stats endpoints (student/tutor)
app.use('/', statsRoutes);

app.use('/api/auth', authRoutes);
app.use('/api/tuitions', tutionRoutes);
app.use('/api/users', userRoutes);
app.use('/api/payments', paymentRoutes.router);
app.use('/api/applications', applicationsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/uploads', uploadsRoutes);

app.get('/', (req, res) => res.json({ ok: true, msg: 'Bashar Teacher SQL server' }));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Server listening on ${PORT}`));
