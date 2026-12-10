/**
 * Switches an existing database from the old real-estate setup to the Swastik Health Tech eye-care setup.
 *  - Replaces pipeline stages, lead sources, tags and lost reasons with the eye-care defaults
 *  - Moves leads from old stage names to the closest new stage (Contacted → Follow Up, etc.)
 *  - Renames lead source 'Meta' → 'Facebook Ad'
 *  - Fills the disease catalogue, services, appointment types and payment modes if they are empty
 *  - Gives every lead without one a readable Lead ID (SHT-yymm-00001)
 *  - Sets disease category from the service a lead asked about, where it is still empty
 * Custom fields, users, auto-assign and lead data are kept. Safe to run more than once.
 * Usage: npm run preset:eyecare      (add --dry-run to only print what would change)
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Lead, { nextLeadCode } from '../src/models/Lead.js';
import Settings from '../src/models/Settings.js';
import {
  DEFAULT_STAGES, DEFAULT_SOURCES, DEFAULT_TAGS, DEFAULT_LOST_REASONS, DEFAULT_DISEASE_CATALOG,
  DEFAULT_SERVICES, DEFAULT_APPOINTMENT_TYPES, DEFAULT_PAYMENT_MODES, categoryForService,
} from '../src/config/eyeCare.js';

dotenv.config();
const DRY = process.argv.includes('--dry-run');

// Old real-estate stage → new eye-care stage
const STAGE_MAP = {
  Contacted: 'Follow Up',
  'Follow-up': 'Follow Up',
  Qualified: 'Interested',
  'Visit Scheduled': 'Appointment Booked',
  'Site Visit Scheduled': 'Appointment Booked',
  'Site Visit Done': 'Consultation Done',
  'Visit Done': 'Consultation Done',
  Negotiation: 'Surgery Scheduled',
  Converted: 'Closed Won',
  Won: 'Closed Won',
  Booked: 'Closed Won',
  Closed: 'Lost',
  Junk: 'Invalid Number',
};

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/bhakti_kunj');
  console.log(`Connected${DRY ? ' (dry run — nothing is saved)' : ''}`);

  const settings = await Settings.get();
  const newNames = new Set(DEFAULT_STAGES.map((s) => s.name));

  // 1. Stages: move leads off stages that no longer exist
  const usedStages = await Lead.distinct('leadStatus');
  for (const old of usedStages) {
    if (newNames.has(old)) continue;
    const oldCategory = settings.stages.find((s) => s.name === old)?.category;
    const to = STAGE_MAP[old] || (oldCategory === 'won' ? 'Closed Won' : oldCategory === 'lost' ? 'Lost' : 'Follow Up');
    const count = await Lead.countDocuments({ leadStatus: old });
    console.log(`Stage "${old}" → "${to}" (${count} leads)`);
    if (!DRY) await Lead.updateMany({ leadStatus: old }, { $set: { leadStatus: to } });
  }

  // 2. Sources
  const metaCount = await Lead.countDocuments({ source: 'Meta' });
  console.log(`Source "Meta" → "Facebook Ad" (${metaCount} leads)`);
  if (!DRY) await Lead.updateMany({ source: 'Meta' }, { $set: { source: 'Facebook Ad' } });
  const usedSources = (await Lead.distinct('source')).filter(Boolean);

  // 3. Settings lists (keep any source still used by leads so filters keep working)
  settings.stages = DEFAULT_STAGES;
  settings.sources = [...new Set([...DEFAULT_SOURCES, ...usedSources.filter((s) => s !== 'Meta')])];
  settings.tags = DEFAULT_TAGS;
  settings.lostReasons = DEFAULT_LOST_REASONS;
  settings.companyName = 'Swastik Health Tech';
  // Mongoose fills missing lists with defaults on load ($isDefault); write them so they are stored in the DB.
  const lists = {
    diseaseCatalog: DEFAULT_DISEASE_CATALOG, services: DEFAULT_SERVICES,
    appointmentTypes: DEFAULT_APPOINTMENT_TYPES, paymentModes: DEFAULT_PAYMENT_MODES, hospitals: [], doctors: [],
  };
  for (const [key, value] of Object.entries(lists)) {
    if (settings.$isDefault(key) || !settings[key]?.length) {
      settings[key] = value;
      settings.markModified(key);
    }
  }
  if (!DRY) await settings.save();
  console.log('Settings updated: stages, sources, tags, lost reasons, eye-care lists');

  // 4. Lead IDs, oldest first so numbers follow creation order
  const missing = await Lead.find({ $or: [{ leadCode: { $exists: false } }, { leadCode: null }, { leadCode: '' }] })
    .select('_id createdAt').sort({ createdAt: 1 }).lean();
  console.log(`Lead IDs to assign: ${missing.length}`);
  if (!DRY) {
    for (const l of missing) {
      await Lead.updateOne({ _id: l._id }, { $set: { leadCode: await nextLeadCode(l.createdAt || new Date()) } });
    }
  }

  // 5. Disease category from service
  const withService = await Lead.find({ service: { $nin: ['', null] }, diseaseCategory: { $in: ['', null] } }).select('_id service').lean();
  let filled = 0;
  for (const l of withService) {
    const cat = categoryForService(l.service);
    if (!cat) continue;
    filled++;
    if (!DRY) await Lead.updateOne({ _id: l._id }, { $set: { diseaseCategory: cat } });
  }
  console.log(`Disease category filled from service: ${filled}`);

  await mongoose.disconnect();
  console.log('Done');
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
