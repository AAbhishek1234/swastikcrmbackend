import LeadFile from '../models/LeadFile.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '../utils/errorHandler.js';
import { findAccessibleLead, actorName } from '../services/leadAccess.js';
import { logActivity } from '../services/activityService.js';
import { saveToDb, openStored, removeStored } from '../services/fileStore.js';
import { isManagerOrAdmin } from '../middlewares/auth.js';

export const listFiles = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  const files = await LeadFile.find({ lead: lead._id }).sort({ createdAt: -1 });
  return sendSuccess(res, 'Files retrieved', files);
});

export const uploadFiles = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  if (!req.files?.length) throw new BadRequestError('No files uploaded');

  // Save every file into the database first; if one fails, take back the ones already stored
  const saved = [];
  try {
    for (const f of req.files) saved.push({ f, id: await saveToDb(f, { lead: lead._id }) });
  } catch (err) {
    await removeStored(saved.map((s) => ({ gridFsId: s.id, originalName: s.f.originalname })));
    throw err;
  }

  const docs = await LeadFile.insertMany(saved.map(({ f, id }) => ({
    lead: lead._id,
    originalName: f.originalname,
    gridFsId: id,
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
  const stream = openStored(file);
  if (!stream) throw new NotFoundError('File is missing from storage');

  // Images, PDFs and recordings can open in the browser; everything else downloads
  const inline = req.query.inline === 'true' && /^(image\/|application\/pdf|audio\/)/.test(file.mimeType);
  stream.once('error', () => {
    if (res.headersSent) return res.end();
    for (const h of ['Content-Type', 'Content-Length', 'Content-Disposition']) res.removeHeader(h);
    res.status(404).json({ success: false, error: { status: 404, message: 'File is missing from storage' } });
  });
  res.setHeader('Content-Type', file.mimeType);
  if (file.size) res.setHeader('Content-Length', file.size);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(file.originalName)}"`);
  stream.pipe(res);
});

export const deleteFile = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  const file = await LeadFile.findOne({ _id: req.params.fileId, lead: lead._id });
  if (!file) throw new NotFoundError('File not found');
  if (!isManagerOrAdmin(req.user) && String(file.uploadedBy) !== String(req.user._id)) {
    throw new ForbiddenError('You can only delete files you uploaded');
  }
  await removeStored([file]);
  await file.deleteOne();
  return sendSuccess(res, 'File deleted');
});
