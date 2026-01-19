const express = require('express');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');

const router = express.Router();

// Create application (Tutor applies)
router.post('/', auth, async (req, res) => {
  try {
    const { tuitionId, message, expectedSalary } = req.body;
    if (!tuitionId) return res.status(400).json({ error: 'tuitionId required' });
    const existing = await prisma.tutorApplication.findFirst({
      where: { tutorId: req.user.userId, tuitionId: tuitionId },
    });
    if (existing) return res.status(400).json({ message: 'Already applied' });
    const tuition = await prisma.tuition.findUnique({ where: { id: tuitionId } });
    if (tuition && tuition.status === 'Assigned')
      return res
        .status(400)
        .json({ message: 'This tuition has already been assigned to another tutor.' });
    const app = await prisma.tutorApplication.create({
      data: {
        tutorId: req.user.userId,
        tuitionId: tuitionId,
        message: message || '',
        expectedSalary: expectedSalary ? parseFloat(expectedSalary) : null,
        status: 'Pending',
      },
    });
    res.json(app);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// List applications. Query: ?forTutor=true to list current tutor's apps
router.get('/', auth, async (req, res) => {
  try {
    const { forTutor } = req.query;
    let where = {};
    if (forTutor === 'true') where.tutorId = req.user.userId;
    const apps = await prisma.tutorApplication.findMany({
      where,
      include: { tutor: { select: { id: true, name: true, email: true } }, tuition: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(apps);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Update application status (accept/reject). Allowed: admin, tutor who applied, or student who owns the tuition
router.patch('/:id', auth, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    const application = await prisma.tutorApplication.findUnique({
      where: { id },
      include: { tuition: true },
    });
    if (!application) return res.status(404).json({ error: 'not found' });
    const isAdmin = req.user.role === 'Admin';
    const isTutor = req.user.userId === application.tutorId;
    const isTuitionOwner = req.user.userId === application.tuition.studentId;
    if (!isAdmin && !isTutor && !isTuitionOwner)
      return res.status(403).json({ error: 'forbidden' });
    const updated = await prisma.tutorApplication.update({ where: { id }, data: { status } });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Get applications for a tuition (Student)
router.get('/tuition/:tuitionId', auth, async (req, res) => {
  try {
    const { tuitionId } = req.params;
    const apps = await prisma.tutorApplication.findMany({ where: { tuitionId: tuitionId } });
    const populated = await Promise.all(
      apps.map(async (app) => ({
        ...app,
        tutor: await prisma.user.findUnique({
          where: { id: app.tutorId },
          select: { id: true, name: true, email: true, phone: true, photoURL: true, isVerified: true },
        }),
      }))
    );
    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Tutor's applications
router.get('/my-applications', auth, async (req, res) => {
  try {
    const apps = await prisma.tutorApplication.findMany({ where: { tutorId: req.user.userId } });
    const populated = await Promise.all(
      apps.map(async (app) => ({
        ...app,
        tuition: await prisma.tuition.findUnique({ where: { id: app.tuitionId } }),
      }))
    );
    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Approved applications for tutor
router.get('/approved', auth, async (req, res) => {
  try {
    const apps = await prisma.tutorApplication.findMany({
      where: { tutorId: req.user.userId, status: 'Approved' },
      orderBy: { createdAt: 'desc' },
    });
    const populated = await Promise.all(
      apps.map(async (app) => {
        const tuition = await prisma.tuition.findUnique({ where: { id: app.tuitionId } });
        const student = tuition
          ? await prisma.user.findUnique({
              where: { id: tuition.studentId },
              select: { id: true, name: true, email: true, phone: true, photoURL: true },
            })
          : null;
        return {
          ...app,
          tuition,
          student,
        };
      })
    );
    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Tutor updates their pending application
router.patch('/:id/update', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    const app = await prisma.tutorApplication.findUnique({ where: { id } });
    if (!app || app.tutorId !== req.user.userId || app.status !== 'Pending')
      return res.status(403).json({ error: 'forbidden' });
    const updated = await prisma.tutorApplication.update({ where: { id }, data: updates });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Student rejects an application
router.patch('/:id/reject', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const updated = await prisma.tutorApplication.update({
      where: { id },
      data: { status: 'Rejected' },
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

module.exports = router;
