import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { BadRequestError } from '../utils/errorHandler.js';

// Older uploads were written here; new files go into MongoDB (see services/fileStore.js)
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const BLOCKED_EXT = new Set(['.exe', '.bat', '.cmd', '.sh', '.msi', '.com', '.scr', '.js', '.html', '.htm']);

// Kept in memory only until the controller writes it to the database
const storage = multer.memoryStorage();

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
