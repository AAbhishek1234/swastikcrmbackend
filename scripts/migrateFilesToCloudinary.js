/**
 * Moves lead files that were stored before Cloudinary (in MongoDB GridFS, or on the server disk in
 * UPLOAD_DIR / ./uploads) to Cloudinary, as private files in the lead's folder, and points the file
 * records at them. The GridFS copy is deleted afterwards; files on disk are left where they are.
 * A file whose bytes cannot be found, or that Cloudinary refuses, is listed and left untouched.
 * Safe to run more than once. Needs the CLOUDINARY_* settings.
 * Usage: npm run migrate:files      (add --dry-run to only print what would change)
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { cloudEnabled, leadFolder } from '../src/services/cloudStore.js';

const DRY = process.argv.includes('--dry-run');
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || 'uploads');

const resourceTypeFor = (mime) => (/^(audio|video)\//.test(mime) ? 'video' : /^image\/(png|jpe?g|gif|webp|heic|heif|bmp)$/.test(mime) ? 'image' : 'raw');

const readGridFs = (bucket, id) => new Promise((resolve, reject) => {
  const parts = [];
  bucket.openDownloadStream(id).on('data', (c) => parts.push(c)).on('error', reject).on('end', () => resolve(Buffer.concat(parts)));
});

const uploadToCloud = (buffer, leadId, resourceType, name) => new Promise((resolve, reject) => {
  const ext = path.extname(name).toLowerCase();
  cloudinary.uploader.upload_stream(
    // Raw files keep their extension in the id, as browser uploads do
    { folder: leadFolder(leadId), type: 'authenticated', resource_type: resourceType, ...(resourceType === 'raw' && ext ? { public_id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}${ext}` } : {}) },
    (err, res) => (err ? reject(err) : resolve(res)),
  ).end(buffer);
});

const run = async () => {
  if (!cloudEnabled()) throw new Error('Cloudinary is not configured (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET)');
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/bhakti_kunj');
  console.log(`Connected to ${mongoose.connection.host}/${mongoose.connection.name}${DRY ? ' (dry run — nothing is changed)' : ''}`);
  const db = mongoose.connection.db;
  const files = db.collection('leadfiles');
  const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: 'leadfiles' });

  const old = await files.find({ $or: [{ cloudPublicId: { $exists: false } }, { cloudPublicId: '' }] }).toArray();
  console.log(`${old.length} file(s) not on Cloudinary yet`);
  let moved = 0, missing = 0, failed = 0;
  for (const f of old) {
    const label = `${f.originalName} (lead ${f.lead})`;
    let buffer = null;
    try {
      if (f.gridFsId) buffer = await readGridFs(bucket, f.gridFsId);
      else if (f.storedName && fs.existsSync(path.join(UPLOAD_DIR, path.basename(f.storedName)))) buffer = fs.readFileSync(path.join(UPLOAD_DIR, path.basename(f.storedName)));
    } catch { buffer = null; }
    if (!buffer) { missing++; console.log(`  MISSING  ${label}: stored bytes not found (${f.gridFsId ? 'GridFS' : `disk ${f.storedName}`})`); continue; }

    const resourceType = resourceTypeFor(f.mimeType || '');
    if (DRY) { console.log(`  would move ${label}: ${buffer.length} B → Cloudinary ${resourceType}`); moved++; continue; }
    let up;
    try {
      up = await uploadToCloud(buffer, f.lead, resourceType, f.originalName || '');
    } catch (err) {
      // Cloudinary refuses a damaged recording or picture as media; keep it as a plain file instead
      if (resourceType === 'raw') { failed++; console.log(`  FAILED   ${label}: ${err.message}`); continue; }
      try { up = await uploadToCloud(buffer, f.lead, 'raw', f.originalName || ''); } catch (err2) { failed++; console.log(`  FAILED   ${label}: ${err2.message}`); continue; }
    }
    await files.updateOne({ _id: f._id }, {
      $set: { cloudPublicId: up.public_id, cloudResourceType: up.resource_type, cloudFormat: up.format || '', size: up.bytes || buffer.length },
      $unset: { gridFsId: '', storedName: '' },
    });
    if (f.gridFsId) await bucket.delete(f.gridFsId).catch(() => {});
    moved++;
    console.log(`  moved    ${label} → ${up.public_id}`);
  }
  console.log(`Done: ${moved} ${DRY ? 'to move' : 'moved'}, ${missing} missing, ${failed} failed.`);
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error('Migration failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
