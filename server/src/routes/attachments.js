const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { attachmentToApi } = require('../utils/mappers');

const router = express.Router();

const UPLOAD_DIR = path.resolve(__dirname, '../../uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// The requirements allow PDF, Excel and Word attachments.
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      // Stored under a generated name; the original is kept in the database.
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${unique}${path.extname(file.originalname).slice(0, 10)}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_TYPES.has(file.mimetype)) {
      return cb(new Error('Only PDF, Excel and Word files can be attached'));
    }
    cb(null, true);
  },
});

router.get('/download/:id', authenticate, async (req, res) => {
  try {
    const record = await prisma.attachment.findUnique({ where: { id: req.params.id } });
    if (!record) return res.status(404).json({ error: 'Attachment not found' });

    // file_path is a generated basename; resolve it and confirm it stays inside
    // the upload directory before serving.
    const resolved = path.resolve(UPLOAD_DIR, path.basename(record.filePath));
    if (resolved !== path.join(UPLOAD_DIR, path.basename(record.filePath))) {
      return res.status(400).json({ error: 'Invalid file path' });
    }
    if (!fs.existsSync(resolved)) return res.status(404).json({ error: 'File is missing from storage' });

    res.download(resolved, record.fileName);
  } catch (err) {
    console.error('Download error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:larId', authenticate, async (req, res) => {
  try {
    const rows = await prisma.attachment.findMany({
      where: { larId: req.params.larId },
      include: { uploadedBy: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(rows.map(attachmentToApi));
  } catch (err) {
    console.error('List attachments error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:larId', authenticate, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });

    const lar = await prisma.larRequest.findUnique({
      where: { id: req.params.larId },
      select: { id: true },
    });
    if (!lar) {
      fs.unlinkSync(path.join(UPLOAD_DIR, req.file.filename));
      return res.status(404).json({ error: 'Request not found' });
    }

    const record = await prisma.attachment.create({
      data: {
        larId: req.params.larId,
        fileName: req.file.originalname,
        filePath: req.file.filename,
        fileType: req.file.mimetype,
        fileSize: BigInt(req.file.size),
        uploadedById: req.user.id,
      },
      include: { uploadedBy: { select: { firstName: true, lastName: true } } },
    });

    res.status(201).json(attachmentToApi(record));
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:id', authenticate, async (req, res) => {
  try {
    const record = await prisma.attachment.findUnique({ where: { id: req.params.id } });
    if (!record) return res.status(404).json({ error: 'Attachment not found' });

    const resolved = path.resolve(UPLOAD_DIR, path.basename(record.filePath));
    if (resolved === path.join(UPLOAD_DIR, path.basename(record.filePath)) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    await prisma.attachment.delete({ where: { id: req.params.id } });
    res.json({ message: 'Attachment deleted' });
  } catch (err) {
    console.error('Delete attachment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Multer rejects oversized or disallowed files before the handler runs.
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File is larger than the 25 MB limit' });
  }
  if (err) return res.status(400).json({ error: err.message });
  next();
});

module.exports = router;
