import fs from 'fs';
import path from 'path';
import LeadFile from '../models/LeadFile.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '../utils/errorHandler.js';
import { findAccessibleLead, actorName } from '../services/leadAccess.js';
import { logActivity } from '../services/activityService.js';
import { UPLOAD_DIR } from '../middlewares/upload.js';
import { isManagerOrAdmin } from '../middlewares/auth.js';

const removeFromDisk = (storedName) => {
  fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(storedName))).catch(() => {});
};

export const listFiles = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  const files = await LeadFile.find({ lead: lead._id }).sort({ createdAt: -1 });
  return sendSuccess(res, 'Files retrieved', files);
});

export const uploadFiles = asyncHandler(async (req, res) => {
  let lead;
  try {
    lead = await findAccessibleLead(req.user, req.params.id);
  } catch (err) {
    (req.files || []).forEach((f) => removeFromDisk(f.filename));
    throw err;
  }
  if (!req.files?.length) throw new BadRequestError('No files uploaded');

  const docs = await LeadFile.insertMany(req.files.map((f) => ({
    lead: lead._id,
    originalName: f.originalname,
    storedName: f.filename,
    mimeType: f.mimetype,
    size: f.size,
    category: req.body.category || 'General',
    uploadedBy: req.user._id,
    uploadedByName: actorName(req.user),
  })));
  await logActivity({ lead, user: req.user, type: 'file', message: `Uploaded ${docs.map((d) => d.originalName).join(', ')}` });
  return sendSuccess(res, `${docs.length} file(s) uploaded`, docs, 201);
});

export const downloadFile = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  const file = await LeadFile.findOne({ _id: req.params.fileId, lead: lead._id });
  if (!file) throw new NotFoundError('File not found');
  const fullPath = path.join(UPLOAD_DIR, path.basename(file.storedName));
  if (!fs.existsSync(fullPath)) throw new NotFoundError('File is missing from storage');

  const inline = req.query.inline === 'true' && /^(image\/|application\/pdf)/.test(file.mimeType);
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(file.originalName)}"`);
  fs.createReadStream(fullPath).pipe(res);
});

export const deleteFile = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  const file = await LeadFile.findOne({ _id: req.params.fileId, lead: lead._id });
  if (!file) throw new NotFoundError('File not found');
  if (!isManagerOrAdmin(req.user) && String(file.uploadedBy) !== String(req.user._id)) {
    throw new ForbiddenError('You can only delete files you uploaded');
  }
  await file.deleteOne();
  removeFromDisk(file.storedName);
  return sendSuccess(res, 'File deleted');
});
