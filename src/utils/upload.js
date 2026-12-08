const path = require('path');
const fs = require('fs');
const multer = require('multer');

function getUploadDir() {
  const dir = process.env.UPLOAD_DIR
    ? path.resolve(process.cwd(), process.env.UPLOAD_DIR)
    : path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, getUploadDir()),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, safeName);
  },
});

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
const ALLOWED_DOC_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

function createImageUpload(maxSizeMb = 2) {
  return multer({
    storage,
    limits: { fileSize: maxSizeMb * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
        return cb(new Error('Only PNG, JPG, WebP, or SVG images are allowed'));
      }
      return cb(null, true);
    },
  });
}

function createDocUpload(maxSizeMb = 5) {
  return multer({
    storage,
    limits: { fileSize: maxSizeMb * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (!ALLOWED_DOC_MIMES.has(file.mimetype)) {
        return cb(new Error('Only PDF, PNG, JPG, or WebP files are allowed'));
      }
      return cb(null, true);
    },
  });
}

module.exports = { getUploadDir, createImageUpload, createDocUpload };
