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

// The MIME type above is whatever the browser claims, so it proves nothing:
// any file can be sent labelled as a PDF. Each allowed extension is therefore
// tied to the bytes its format actually starts with, and the stored file is
// checked against them before it is accepted.
const PDF = [0x25, 0x50, 0x44, 0x46];                               // %PDF
const ZIP = [0x50, 0x4b, 0x03, 0x04];                               // .xlsx / .docx
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];       // .xls / .doc
const SIGNATURES = {
  '.pdf': PDF, '.xlsx': ZIP, '.docx': ZIP, '.xls': OLE, '.doc': OLE,
};

function matchesSignature(filePath, ext) {
  const expected = SIGNATURES[ext];
  if (!expected) return false;
  const head = Buffer.alloc(expected.length);
  const fd = fs.openSync(filePath, 'r');
  try {
    fs.readSync(fd, head, 0, expected.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  return expected.every((byte, i) => head[i] === byte);
}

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
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_TYPES.has(file.mimetype) || !SIGNATURES[ext]) {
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

    const stored = path.join(UPLOAD_DIR, req.file.filename);
    const discard = () => { if (fs.existsSync(stored)) fs.unlinkSync(stored); };

    const lar = await prisma.larRequest.findUnique({
      where: { id: req.params.larId },
      select: { id: true },
    });
    if (!lar) {
      discard();
      return res.status(404).json({ error: 'Request not found' });
    }
    if (!matchesSignature(stored, path.extname(req.file.originalname).toLowerCase())) {
      discard();
      return res.status(400).json({ error: 'That file is not a genuine PDF, Excel or Word document' });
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
