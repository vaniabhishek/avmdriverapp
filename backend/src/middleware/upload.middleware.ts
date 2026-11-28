import multer from 'multer';
import { AppError } from '../shared/types/api.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB ceiling (client compresses to < 500 KB)

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype.toLowerCase())) {
      cb(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only JPEG, PNG, and WEBP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});
