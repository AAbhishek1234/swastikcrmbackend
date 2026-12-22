import { Readable } from 'stream';
import { v2 as cloudinary } from 'cloudinary';
import logger from '../config/logger.js';

/**
 * Lead files on Cloudinary. The browser uploads straight to Cloudinary with a signature from us, so the
 * API secret never leaves the server. Files are stored as "authenticated" (private): nobody can open them
 * from a Cloudinary link; the CRM streams them to signed-in users through /api/leads/:id/files/:fileId.
 *
 * Settings: CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>
 *       or: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
 * These are required: without them nobody can upload files.
 */
let configured = false;
const config = () => {
  if (!configured) {
    if (process.env.CLOUDINARY_CLOUD_NAME) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true,
      });
    } else {
      cloudinary.config(true); // reads CLOUDINARY_URL
      cloudinary.config({ secure: true });
    }
    configured = true;
  }
  return cloudinary.config();
};

export const cloudEnabled = () => {
  const c = config();
  return Boolean(c.cloud_name && c.api_key && c.api_secret);
};

/** Every file of a lead sits in its own folder, so an upload signed for one lead cannot be filed under another. */
export const leadFolder = (leadId) => `${(process.env.CLOUDINARY_FOLDER || 'swastik-crm').replace(/\/+$/, '')}/leads/${leadId}`;

const DELIVERY_TYPE = 'authenticated';
export const RESOURCE_TYPES = ['image', 'video', 'raw'];

/** Signature for direct browser uploads into this lead's folder. Cloudinary accepts it for one hour. */
export const signLeadUpload = (leadId) => {
  const c = config();
  const params = { timestamp: Math.round(Date.now() / 1000), folder: leadFolder(leadId), type: DELIVERY_TYPE };
  const signature = cloudinary.utils.api_sign_request(params, c.api_secret);
  return { enabled: true, cloudName: c.cloud_name, apiKey: c.api_key, ...params, signature };
};

/** True when this upload result really came from Cloudinary for our account (its response is signed). */
export const isGenuineUpload = (u) => {
  config();
  return Boolean(u?.public_id && u?.version && u?.signature)
    && cloudinary.utils.verify_api_response_signature(String(u.public_id), String(u.version), String(u.signature));
};

/** Readable stream of a Cloudinary file, through a short-lived signed download link; null if it is gone. */
export const openCloud = async (doc) => {
  config();
  const url = cloudinary.utils.private_download_url(doc.cloudPublicId, doc.cloudFormat || '', {
    resource_type: doc.cloudResourceType || 'raw',
    type: DELIVERY_TYPE,
    expires_at: Math.round(Date.now() / 1000) + 300,
  });
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    logger.warn(`cloudStore: could not fetch ${doc.cloudPublicId}: HTTP ${res.status}`);
    return null;
  }
  return Readable.fromWeb(res.body);
};

export const removeCloud = async (doc) => {
  config();
  const r = await cloudinary.uploader.destroy(doc.cloudPublicId, {
    resource_type: doc.cloudResourceType || 'raw', type: DELIVERY_TYPE, invalidate: true,
  });
  if (r?.result !== 'ok' && r?.result !== 'not found') throw new Error(`Cloudinary delete failed: ${r?.result || 'unknown'}`);
};
