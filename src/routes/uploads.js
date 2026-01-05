const express = require('express');
const multer = require('multer');
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const s3 = require('../s3Client');
const prisma = require('../prismaClient');
const auth = require('../middleware/auth');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const router = express.Router();

const ALLOWED_MIMETYPES = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf'];
// Server-side multipart upload (auth required)
router.post('/upload', auth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'file required' });
    if (!ALLOWED_MIMETYPES.includes(req.file.mimetype))
      return res.status(400).json({ error: 'file type not allowed' });
    const bucket = process.env.AWS_S3_BUCKET;
    if (!bucket) return res.status(500).json({ error: 'S3 bucket not configured' });
    const key = `uploads/${Date.now()}-${req.file.originalname.replace(/[^a-zA-Z0-9_.-]/g, '_')}`;
    const cmd = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: req.file.buffer,
      ContentType: req.file.mimetype,
    });
    await s3.send(cmd);
    const url = `https://${bucket}.s3.${
      process.env.AWS_REGION || 'us-east-1'
    }.amazonaws.com/${key}`;

    // Persist media record
    let media = null;
    try {
      media = await prisma.media.create({
        data: { url, key, userId: req.user?.userId, tuitionId: req.body.tuitionId || null },
      });
    } catch (e) {
      console.warn('failed to save media record', e);
    }
    res.json({ url, key, media });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'upload failed' });
  }
});
// Presign endpoint: returns a presigned PUT URL for direct client upload
router.post('/presign', auth, async (req, res) => {
  try {
    const { filename, contentType } = req.body;
    if (!filename || !contentType)
      return res.status(400).json({ error: 'filename and contentType required' });
    if (!ALLOWED_MIMETYPES.includes(contentType))
      return res.status(400).json({ error: 'file type not allowed' });
    const bucket = process.env.AWS_S3_BUCKET;
    if (!bucket) return res.status(500).json({ error: 'S3 bucket not configured' });
    const key = `uploads/${Date.now()}-${filename.replace(/[^a-zA-Z0-9_.-]/g, '_')}`;
    const cmd = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType });
    const signedUrl = await getSignedUrl(s3, cmd, { expiresIn: 3600 });
    res.json({
      url: signedUrl,
      key,
      expiresIn: 3600,
      s3Url: `https://${bucket}.s3.${process.env.AWS_REGION || 'us-east-1'}.amazonaws.com/${key}`,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'presign failed' });
  }
});

// Client calls this after successful direct upload to persist DB record
router.post('/complete', auth, async (req, res) => {
  try {
    const { key, tuitionId } = req.body;
    if (!key) return res.status(400).json({ error: 'key required' });
    const bucket = process.env.AWS_S3_BUCKET;
    if (!bucket) return res.status(500).json({ error: 'S3 bucket not configured' });
    const url = `https://${bucket}.s3.${
      process.env.AWS_REGION || 'us-east-1'
    }.amazonaws.com/${key}`;
    const media = await prisma.media.create({
      data: { url, key, userId: req.user.userId, tuitionId: tuitionId || null },
    });
    res.json({ media });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'complete failed' });
  }
});
module.exports = router;
