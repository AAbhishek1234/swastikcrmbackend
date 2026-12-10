/**
 * Puts every existing lead's phone into the CRM's one format (Indian numbers as 10 digits).
 * New leads are already saved this way; run this once for leads saved before the change.
 * It only rewrites phone / alternatePhone. It also lists numbers that now belong to more
 * than one lead (duplicates), so a manager can merge or delete them. Nothing is merged here.
 * Usage: npm run phones:normalise      (add --dry-run to only print what would change)
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Lead from '../src/models/Lead.js';
import { normalisePhone } from '../src/utils/phone.js';

dotenv.config();
const DRY = process.argv.includes('--dry-run');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/bhakti_kunj');
  const leads = await Lead.find({}, 'leadCode name phone alternatePhone').lean();
  let changed = 0;

  for (const l of leads) {
    const set = {};
    const p = normalisePhone(l.phone);
    if (p && p !== l.phone) set.phone = p;
    if (l.alternatePhone) {
      const a = normalisePhone(l.alternatePhone);
      if (a !== l.alternatePhone) set.alternatePhone = a;
    }
    if (!Object.keys(set).length) continue;
    changed++;
    console.log(`${l.leadCode || l._id}  ${l.name}:  ${l.phone}${set.phone ? ` -> ${set.phone}` : ''}${set.alternatePhone ? `  (alt ${l.alternatePhone} -> ${set.alternatePhone})` : ''}`);
    // updateOne skips the save hooks on purpose: only the phone fields change.
    if (!DRY) await Lead.updateOne({ _id: l._id }, { $set: set });
  }

  // Duplicates after normalising (counted on the new values, even in a dry run)
  const byPhone = new Map();
  for (const l of leads) {
    const p = normalisePhone(l.phone);
    if (!p || p === '0000000000') continue;
    byPhone.set(p, [...(byPhone.get(p) || []), `${l.leadCode || l._id} ${l.name}`]);
  }
  const dups = [...byPhone].filter(([, list]) => list.length > 1);

  console.log(`\n${DRY ? '[dry run] would update' : 'Updated'} ${changed} of ${leads.length} lead(s).`);
  if (dups.length) {
    console.log(`\n${dups.length} phone number(s) belong to more than one lead — merge or delete these by hand:`);
    for (const [p, list] of dups) console.log(`  ${p}: ${list.join('  |  ')}`);
  } else console.log('No duplicate phone numbers.');
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
