import LeadFile from '../models/LeadFile.js';
import logger from '../config/logger.js';
import { removeCloud } from './cloudStore.js';

/**
 * Lead files (call recordings, receipts, reports) live only on Cloudinary, as private files.
 * The browser uploads them there directly (see services/cloudStore.js and controllers/fileController.js).
 */

/** Deletes these files from Cloudinary. A file that is already gone is not an error. */
export const removeStored = async (docs) => {
  await Promise.all(docs.map(async (d) => {
    if (!d.cloudPublicId) return;
    try {
      await removeCloud(d);
    } catch (err) {
      logger.warn(`fileStore: could not remove ${d.originalName} from Cloudinary: ${err.message}`);
    }
  }));
};

/** The lead's own files among these ids, in the shape stored on an activity (call / remark). */
export const filesForActivity = async (leadId, fileIds) => {
  if (!fileIds?.length) return [];
  const docs = await LeadFile.find({ _id: { $in: fileIds }, lead: leadId }).select('originalName mimeType').lean();
  return docs.map((d) => ({ fileId: d._id, name: d.originalName, mimeType: d.mimeType }));
};

/** Removes every file of these leads: the records and their Cloudinary files. */
export const removeLeadFiles = async (leadIds) => {
  const docs = await LeadFile.find({ lead: { $in: leadIds } }).select('originalName cloudPublicId cloudResourceType').lean();
  await removeStored(docs);
  await LeadFile.deleteMany({ lead: { $in: leadIds } });
};
