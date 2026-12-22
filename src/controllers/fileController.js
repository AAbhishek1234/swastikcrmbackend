import LeadFile from '../models/LeadFile.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { NotFoundError, BadRequestError, ForbiddenError, AppError } from '../utils/errorHandler.js';
import { findAccessibleLead, actorName } from '../services/leadAccess.js';
import { logActivity } from '../services/activityService.js';
import { removeStored } from '../services/fileStore.js';
import path from 'path';
import { isManagerOrAdmin } from '../middlewares/auth.js';
import { cloudEnabled, signLeadUpload, isGenuineUpload, leadFolder, openCloud, removeCloud, RESOURCE_TYPES } from '../services/cloudStore.js';

// Lead files live only on Cloudinary: the browser uploads them there (see services/cloudStore.js).
const BLOCKED_EXT = new Set(['.exe', '.bat', '.cmd', '.sh', '.msi', '.com', '.scr', '.js', '.html', '.htm']);
const maxMb = parseInt(process.env.MAX_UPLOAD_MB || '15', 10);
const MAX_FILES = 10;
const notConfigured = () => new AppError('File uploads are not set up yet (Cloudinary). Please contact the admin.', 503);
/** Why this file may not be uploaded, or '' when it is fine. */
const refuseFile = (name, size) => {
  const ext = path.extname(String(name || '')).toLowerCase();
  if (BLOCKED_EXT.has(ext)) return `File type ${ext} is not allowed`;
  if (Number(size) > maxMb * 1024 * 1024) return `${name} is larger than ${maxMb} MB`;
  return '';
};

export const listFiles = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  const files = await LeadFile.find({ lead: lead._id }).sort({ createdAt: -1 });
  return sendSuccess(res, 'Files retrieved', files);
});

/**
 * POST /api/leads/:id/files/sign — lets the browser upload straight to Cloudinary.
 * Body: { files: [{ name, size }] }.
 */
export const signUpload = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  if (!cloudEnabled()) throw notConfigured();
  const files = Array.isArray(req.body?.files) ? req.body.files : [];
  if (files.length > MAX_FILES) throw new BadRequestError(`Upload at most ${MAX_FILES} files at a time`);
  for (const f of files) {
    const why = refuseFile(f?.name, f?.size);
    if (why) throw new BadRequestError(why);
  }
  return sendSuccess(res, 'Upload signed', { ...signLeadUpload(lead._id), maxMb });
});

/**
 * POST /api/leads/:id/files/cloud — records files the browser has uploaded to Cloudinary.
 * Body: { category?, files: [{ public_id, version, signature, resource_type, format?, bytes, name, mimeType }] }
 * (public_id … bytes exactly as Cloudinary answered the upload).
 */
export const registerCloudFiles = asyncHandler(async (req, res) => {
  const lead = await findAccessibleLead(req.user, req.params.id);
  if (!cloudEnabled()) throw notConfigured();
  const list = Array.isArray(req.body?.files) ? req.body.files : [];
  if (!list.length) throw new BadRequestError('No files uploaded');
  if (list.length > MAX_FILES) throw new BadRequestError(`Upload at most ${MAX_FILES} files at a time`);

  const folder = `${leadFolder(lead._id)}/`;
  const files = list.map((u) => ({
    u,
    resourceType: RESOURCE_TYPES.includes(u?.resource_type) ? u.resource_type : 'raw',
    name: String(u?.name || u?.original_filename || 'file').slice(0, 200),
  }));
  // Only genuine uploads into this lead's own folder; anything refused is removed from Cloudinary again.
  const refused = files.filter(({ u, name }) => !String(u?.public_id || '').startsWith(folder) || !isGenuineUpload(u) || refuseFile(name, u?.bytes));
  if (refused.length) {
    await Promise.all(refused
      .filter(({ u }) => String(u?.public_id || '').startsWith(folder) && isGenuineUpload(u))
      .map(({ u, resourceType }) => removeCloud({ cloudPublicId: u.public_id, cloudResourceType: resourceType }).catch(() => {})));
    const why = refused.map(({ u, name }) => refuseFile(name, u?.bytes)).find(Boolean);
    throw new BadRequestError(why || 'The upload could not be verified. Please try again.');
  }

  const docs = await LeadFile.insertMany(files.map(({ u, resourceType, name }) => ({
    lead: lead._id,
    originalName: name,
    cloudPublicId: u.public_id,
    cloudResourceType: resourceType,
    cloudFormat: String(u.format || '').slice(0, 20),
    mimeType: String(u.mimeType || 'application/octet-stream').slice(0, 100),
    size: Number(u.bytes) || 0,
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
  const stream = file.cloudPublicId ? await openCloud(file) : null;
  if (!stream) throw new NotFoundError('File is missing from storage');

  // Images, PDFs and recordings can open in the browser; everything else downloads
  const inline = req.query.inline === 'true' && /^(image\/|application\/pdf|audio\/)/.test(file.mimeType);
  stream.once('error', () => {
    if (res.headersSent) return res.end();
    for (const h of ['Content-Type', 'Content-Length', 'Content-Disposition']) res.removeHeader(h);
    res.status(404).json({ success: false, error: { status: 404, message: 'File is missing from storage' } });
  });
  res.setHeader('Content-Type', file.mimeType);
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
