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

const disk = multer.diskStorage({
  destination: (req, file, cb) => cb(null, getUploadDir()),
  filename: (req, file, cb) => {
    const ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'application/pdf': '.pdf' }[file.mimetype];
    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, safeName);
  },
});

const storage = {
  _removeFile: disk._removeFile.bind(disk),
  _handleFile(req, file, done) {
    disk._handleFile(req, file, async (err, info) => {
      if (err) return done(err);
      try {
        const handle = await fs.promises.open(info.path, 'r');
        const header = Buffer.alloc(12);
        try { await handle.read(header, 0, header.length, 0); } finally { await handle.close(); }
        const valid = {
          'image/png': header.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
          'image/jpeg': header.subarray(0, 3).toString('hex') === 'ffd8ff',
          'image/webp': header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8) === 'WEBP',
          'application/pdf': header.toString('ascii', 0, 5) === '%PDF-',
        };
        if (!valid[file.mimetype]) throw Object.assign(new Error('File content does not match the selected type'), { status: 400 });
        return done(null, info);
      } catch (error) {
        await fs.promises.unlink(info.path).catch(() => {});
        return done(error);
      }
    });
  },
};

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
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
      if (req.app.locals.demo) return cb(Object.assign(new Error('Uploads are disabled in the demo.'), { code: 'UPLOAD_ERROR' }));
      if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
        return cb(Object.assign(new Error('Only PNG, JPG, or WebP images are allowed'), { code: 'UPLOAD_ERROR' }));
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
      if (req.app.locals.demo) return cb(Object.assign(new Error('Uploads are disabled in the demo.'), { code: 'UPLOAD_ERROR' }));
      if (!ALLOWED_DOC_MIMES.has(file.mimetype)) {
        return cb(Object.assign(new Error('Only PDF, PNG, JPG, or WebP files are allowed'), { code: 'UPLOAD_ERROR' }));
      }
      return cb(null, true);
    },
  });
}

module.exports = { getUploadDir, createImageUpload, createDocUpload };
