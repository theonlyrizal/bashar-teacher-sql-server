const express = require('express');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/me', auth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: { 
        id: true, email: true, name: true, role: true, phone: true, photoURL: true, isVerified: true, isActive: true, createdAt: true,
        school: true, class: true, bio: true, address: true,
        location: true, expectedSalary: true, about: true, experience: true, qualifications: true, skills: true
      },
    });
    if (!user) return res.status(404).json({ error: 'not found' });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Public: get all verified tutors
router.get('/tutors', async (req, res) => {
  try {
    const tutors = await prisma.user.findMany({
      where: { role: 'Tutor', isVerified: true },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, email: true, photoURL: true },
    });
    res.json(tutors);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Public: latest verified tutors (home page)
router.get('/tutors/latest', async (req, res) => {
  try {
    const tutors = await prisma.user.findMany({
      where: { role: 'Tutor', isVerified: true },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: { id: true, name: true, email: true, photoURL: true },
    });
    res.json(tutors);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Public: get tutor profile by id
router.get('/tutors/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const tutor = await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, photoURL: true, role: true, isVerified: true },
    });
    if (!tutor || tutor.role !== 'Tutor') return res.status(404).json({ error: 'not found' });
    res.json(tutor);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

router.patch('/:id', auth, async (req, res) => {
  const { id } = req.params;
  const updates = {};

  // SECURITY: If updating Role, MUST be Admin
  if (req.body.role) {
    if (req.user.role !== 'Admin') {
      return res.status(403).json({ error: 'Only Admins can change roles' });
    }
    updates.role = req.body.role;
  }

  // SECURITY: If not Admin, can ONLY update self
  if (req.user.role !== 'Admin' && req.user.userId !== id) {
    return res.status(403).json({ error: 'forbidden' });
  }

  const allowed = [
    'name', 'phone', 'photoURL', 'isActive', 'isVerified',
    'school', 'class', 'bio', 'address',
    'location', 'expectedSalary', 'about', 'experience', 'qualifications', 'skills'
  ];
  for (const k of allowed) if (req.body[k] !== undefined) updates[k] = req.body[k];

  try {
    const user = await prisma.user.update({
      where: { id },
      data: updates,
      select: { 
        id: true, email: true, name: true, role: true, phone: true, photoURL: true, isVerified: true, isActive: true,
        school: true, class: true, bio: true, address: true,
        location: true, expectedSalary: true, about: true, experience: true, qualifications: true, skills: true
      },
    });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

module.exports = router;
