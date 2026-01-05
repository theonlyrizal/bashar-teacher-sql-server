const express = require('express');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');

const router = express.Router();

// Student Stats
router.get('/student/stats', auth, async (req, res) => {
  try {
    const studentId = req.user.userId;
    const totalTuitions = await prisma.tuition.count({ where: { studentId } });
    const approvedTuitions = await prisma.tuition.count({
      where: { studentId, status: { in: ['Approved', 'Assigned'] } },
    });

    const myTuitions = await prisma.tuition.findMany({
      where: { studentId },
      select: { id: true },
    });
    const tuitionIds = myTuitions.map((t) => t.id);
    const totalApplications = await prisma.tutorApplication.count({
      where: { tuitionId: { in: tuitionIds } },
    });

    const transactions = await prisma.transaction.findMany({ where: { studentId } });
    const totalPayments = transactions.length;
    const totalSpent = transactions.reduce((s, t) => s + (t.amount || 0), 0);

    res.json({ totalTuitions, approvedTuitions, totalApplications, totalPayments, totalSpent });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Tutor Stats
router.get('/tutor/stats', auth, async (req, res) => {
  try {
    const tutorId = req.user.userId;
    const totalApplications = await prisma.tutorApplication.count({ where: { tutorId } });
    const approvedApplications = await prisma.tutorApplication.count({
      where: { tutorId, status: 'Approved' },
    });
    const pendingApplications = await prisma.tutorApplication.count({
      where: { tutorId, status: 'Pending' },
    });

    const transactions = await prisma.transaction.findMany({ where: { tutorId } });
    const totalRevenue = transactions.reduce((s, t) => s + (t.tutorPayment || 0), 0);

    res.json({ totalApplications, approvedApplications, pendingApplications, totalRevenue });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

module.exports = router;
