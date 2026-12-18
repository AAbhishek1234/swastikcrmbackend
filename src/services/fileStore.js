import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import LeadFile from '../models/LeadFile.js';
import { UPLOAD_DIR } from '../middlewares/upload.js';
import logger from '../config/logger.js';

/**
 * Lead files (call recordings, receipts, reports) are kept inside MongoDB with GridFS, so they survive
 * server restarts and redeploys (Render's disk is wiped on each one). Files uploaded before this change
 * live in UPLOAD_DIR on disk and are still read from there.
 */
const BUCKET = 'leadfiles';
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });

/** Stores one uploaded file (multer memory storage) and returns its GridFS id. */
export const saveToDb = (file, metadata = {}) => new Promise((resolve, reject) => {
  const upload = bucket().openUploadStream(file.originalname, { metadata: { ...metadata, contentType: file.mimetype } });
  upload.once('error', reject);
  upload.once('finish', () => resolve(upload.id));
  upload.end(file.buffer);
});

/** Readable stream of a stored file; the caller handles 'error' (e.g. missing file). */
export const openStored = (doc) => {
  if (doc.gridFsId) return bucket().openDownloadStream(doc.gridFsId);
  const fullPath = path.join(UPLOAD_DIR, path.basename(doc.storedName || ''));
  if (!doc.storedName || !fs.existsSync(fullPath)) return null;
  return fs.createReadStream(fullPath);
};

/** Deletes the stored bytes of these LeadFile documents (database or old disk copies). */
export const removeStored = async (docs) => {
  await Promise.all(docs.map(async (d) => {
    try {
      if (d.gridFsId) await bucket().delete(d.gridFsId);
      else if (d.storedName) await fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(d.storedName)));
    } catch (err) {
      if (!/not found|ENOENT/i.test(err.message)) logger.warn(`fileStore: could not remove ${d.originalName}: ${err.message}`);
    }
  }));
};

/** The lead's own files among these ids, in the shape stored on an activity (call / remark). */
export const filesForActivity = async (leadId, fileIds) => {
  if (!fileIds?.length) return [];
  const docs = await LeadFile.find({ _id: { $in: fileIds }, lead: leadId }).select('originalName mimeType').lean();
  return docs.map((d) => ({ fileId: d._id, name: d.originalName, mimeType: d.mimeType }));
};

/** Removes every file of these leads: the records and their stored bytes. */
export const removeLeadFiles = async (leadIds) => {
  const docs = await LeadFile.find({ lead: { $in: leadIds } }).select('gridFsId storedName originalName').lean();
  await removeStored(docs);
  await LeadFile.deleteMany({ lead: { $in: leadIds } });
};
