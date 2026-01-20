const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');
const firebaseAdmin = require('../firebaseAdmin');

const router = express.Router();

function signToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET || 'dev',
    { expiresIn: '7d' }
  );
}

// Register (supports ADMIN_TOKEN)
router.post('/register', async (req, res) => {
  const { 
    email, password, name, role, adminToken, phone, photoURL,
    school, class: classField, bio, address,            // Student fields
    location, expectedSalary, about, experience, qualifications, skills // Tutor fields
  } = req.body;
  if (!email) return res.status(400).json({ error: 'email required' });
  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(400).json({ error: 'email exists' });
    let assignedRole = role;
    if (adminToken && adminToken === process.env.ADMIN_TOKEN) assignedRole = 'Admin';
    if (!assignedRole) assignedRole = 'Student';
    const hash = password ? await bcrypt.hash(password, 10) : null;

    // Prepare user data with role-specific fields
    const userData = {
      email,
      passwordHash: hash,
      name,
      role: assignedRole,
      phone: phone || '',
      photoURL: photoURL || '',
      isActive: true,
      // Optional Student Fields
      school,
      class: classField,
      bio,
      address,
      // Optional Tutor Fields
      location,
      expectedSalary: expectedSalary ? parseFloat(expectedSalary) : null,
      about,
      experience,
      qualifications: qualifications || [],
      skills: skills || [],
    };

    const user = await prisma.user.create({
      data: userData,
    });
    const token = signToken(user);
    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        photoURL: user.photoURL,
      },
      token,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Login (supports ADMIN_TOKEN bypass)
router.post('/login', async (req, res) => {
  const { email, password, adminToken } = req.body;
  try {
    if (adminToken && adminToken === process.env.ADMIN_TOKEN) {
      const token = jwt.sign(
        { userId: 'admin-static-id', email: 'admin@bashar.com', role: 'Admin' },
        process.env.JWT_SECRET || 'dev',
        { expiresIn: '7d' }
      );
      return res.json({
        success: true,
        token,
        user: {
          id: 'admin-static-id',
          name: 'Super Admin',
          email: 'admin@bashar.com',
          role: 'Admin',
        },
      });
    }

    if (!email || !password) return res.status(400).json({ error: 'email and password required' });
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) {
      console.log('Login failed: User not found or no has for email:', email);
      return res.status(401).json({ error: 'invalid credentials' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
       console.log('Login failed: Password mismatch for email:', email);
       return res.status(401).json({ error: 'invalid credentials' });
    }
    const token = signToken(user);
    res.json({ success: true, user: { id: user.id, email: user.email, name: user.name, role: user.role }, token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Google social login via Firebase ID token
router.post('/google', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: 'Token required' });
  if (!firebaseAdmin) return res.status(500).json({ error: 'Firebase not configured on server' });
  try {
    const decoded = await firebaseAdmin.auth().verifyIdToken(token);
    const { email, name, picture, uid } = decoded;
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: { email, name, role: 'Student', photoURL: picture, firebaseUid: uid },
      });
    } else {
      if (!user.firebaseUid) {
        await prisma.user.update({
          where: { id: user.id },
          data: { firebaseUid: uid, photoURL: picture },
        });
      }
    }
    const jwtToken = signToken(user);
    res.json({
      success: true,
      token: jwtToken,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  } catch (err) {
    console.error('Firebase token verify failed', err);
    res.status(401).json({ error: 'Invalid token' });
  }
});

// Verify token (alias) - returns user profile if token is valid
router.get('/verify-token', auth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        photoURL: true,
        phone: true,
        createdAt: true,
      },
    });
    if (!user) return res.status(404).json({ error: 'not found' });
    res.json({ success: true, user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// /me endpoint - same as verify-token for backward compatibility
router.get('/me', auth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        photoURL: true,
        phone: true,
        createdAt: true,
        isActive: true,
      },
    });
    if (!user) return res.status(404).json({ error: 'not found' });
    res.json({ success: true, user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

module.exports = router;
