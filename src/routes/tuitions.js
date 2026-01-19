const express = require('express');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');

const router = express.Router();

// Create tuition (Student)
router.post('/', auth, async (req, res) => {
  const { title, description, subject, location, price, class: classField, budget } = req.body;
  try {
    const tuition = await prisma.tuition.create({
      data: {
        title,
        description,
        subject,
        location,
        class: classField || null,
        price: price ? parseFloat(price) : budget ? parseFloat(budget) : null,
        studentId: req.user.userId,
        status: 'Pending',
      },
    });
    res.json(tuition);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Public list with pagination and filters (only Approved)
router.get('/', async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 9;
  const skip = (page - 1) * limit;
  const { search, subject, location, class: classFilter, sortBy, sortOrder } = req.query;
  try {
    let where = { status: 'Approved' };
    if (search) {
      where.OR = [
        { subject: { contains: search, mode: 'insensitive' } },
        { location: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (subject) where.subject = subject;
    if (location) where.location = { contains: location, mode: 'insensitive' };
    if (classFilter) where.class = classFilter;
    let orderBy = { createdAt: 'desc' };
    if (sortBy) orderBy = { [sortBy]: sortOrder === 'asc' ? 'asc' : 'desc' };
    const total = await prisma.tuition.count({ where });
    const tuitions = await prisma.tuition.findMany({ 
      where, 
      orderBy, 
      skip, 
      take: limit,
      include: {
        student: {
          select: { id: true, name: true, photoURL: true }
        }
      }
    });
    res.json({ tuitions, pagination: { total, page, pages: Math.ceil(total / limit) } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Latest public tuitions
router.get('/latest', async (req, res) => {
  try {
    const tuitions = await prisma.tuition.findMany({
      where: { status: 'Approved' },
      orderBy: { createdAt: 'desc' },
      take: 6,
    });
    res.json(tuitions);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Get own tuitions (Student)
router.get('/my-tuitions', auth, async (req, res) => {
  try {
    const tuitions = await prisma.tuition.findMany({
      where: { studentId: req.user.userId },
      orderBy: { createdAt: 'desc' },
    });
    res.json(tuitions);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Get tuition by id
router.get('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const tuition = await prisma.tuition.findUnique({ 
      where: { id },
      include: {
        student: {
          select: { id: true, name: true, email: true, phone: true, photoURL: true }
        }
      }
    });
    if (!tuition) return res.status(404).json({ error: 'not found' });
    res.json(tuition);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Student updates own tuition
router.patch('/:id', auth, async (req, res) => {
  const { id } = req.params;
  const updates = req.body;
  try {
    const existing = await prisma.tuition.findUnique({ where: { id } });
    if (!existing || existing.studentId !== req.user.userId)
      return res.status(403).json({ error: 'Tuition not found or unauthorized' });

    // Prevent updating critical fields
    delete updates.id;
    delete updates.studentId;
    delete updates.status; // students cannot change status directly

    // Auto-fixing budget/price parsing if sent as string
    if (updates.budget) updates.price = parseFloat(updates.budget);
    if (updates.price) updates.price = parseFloat(updates.price);
    delete updates.budget; // Remove budget as it's mapped to price

    const updated = await prisma.tuition.update({ where: { id }, data: updates });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Delete tuition (owner or admin handled in admin routes)
router.delete('/:id', auth, async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await prisma.tuition.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'not found' });
    if (existing.studentId !== req.user.userId && req.user.role !== 'Admin')
      return res.status(403).json({ error: 'forbidden' });
    await prisma.tuition.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Apply to a tuition (Tutor)
router.post('/:id/apply', auth, async (req, res) => {
  const { id } = req.params; // tuition id
  const { message } = req.body;
  try {
    const app = await prisma.tutorApplication.create({
      data: { tutorId: req.user.userId, tuitionId: id, message, status: 'Pending' },
    });
    res.json(app);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

module.exports = router;
