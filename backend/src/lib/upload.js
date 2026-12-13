import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { Errors } from '../lib/errors.js';

export const UPLOAD_DIR = process.env.RECEIPT_UPLOAD_DIR || path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  },
});

// Tangkap semua ke memori dulu untuk validasi ukuran/tipenya dengan kode error
// kontrak (IMAGE_TOO_LARGE / UNSUPPORTED_IMAGE / IMAGE_REQUIRED).
const memStorage = multer.memoryStorage();

const uploadMem = multer({ storage: memStorage, limits: { fileSize: MAX_BYTES + 1 } });

/**
 * Middleware unggah satu berkas `image`. Menormalkan error multer ke kode kontrak.
 * Setelah lolos, berkas tersedia di req.file (buffer). Penyimpanan ke disk
 * dilakukan service (agar SHA-256 dapat dihitung sebelum menulis).
 */
export function uploadImage(req, res, next) {
  uploadMem.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(Errors.tooLarge('IMAGE_TOO_LARGE', 'Ukuran gambar melebihi 8 MB.'));
      }
      return next(Errors.validation('Unggahan tidak valid.', [
        { in: 'body', field: 'image', message: err.message },
      ]));
    }
    if (!req.file) {
      return next(Errors.imageRequired());
    }
    if (!ALLOWED_MIME.has(req.file.mimetype)) {
      // hapus tidak perlu: belum ditulis ke disk (memory storage).
      return next(Errors.unsupportedImage());
    }
    // Tulis ke disk sekarang (buffer tersedia).
    const ext = req.file.mimetype === 'image/png' ? '.png' : req.file.mimetype === 'image/webp' ? '.webp' : '.jpg';
    const name = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
    const full = path.join(UPLOAD_DIR, name);
    fs.writeFileSync(full, req.file.buffer);
    req.file.path = full;
    req.file.filename = name;
    next();
  });
}

export { storage, MAX_BYTES, ALLOWED_MIME };
