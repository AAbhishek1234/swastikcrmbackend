import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { BadRequestError } from '../utils/errorHandler.js';

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const BLOCKED_EXT = new Set(['.exe', '.bat', '.cmd', '.sh', '.msi', '.com', '.scr', '.js', '.html', '.htm']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});

const maxMb = parseInt(process.env.MAX_UPLOAD_MB || '15', 10);

export const uploadLeadFiles = multer({
  storage,
  limits: { fileSize: maxMb * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (BLOCKED_EXT.has(ext)) return cb(new BadRequestError(`File type ${ext} is not allowed`));
    cb(null, true);
  },
}).array('files', 10);
