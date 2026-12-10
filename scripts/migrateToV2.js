/**
 * One-time upgrade for data created before CRM v2.
 *  - Links leads whose `assignedTo` is a free-text name to the matching user (assignedUser)
 *  - Fills new lead fields (priority, tags, dealValue, callCount, enquiryCount) where missing
 *  - Sets name/isActive on existing users
 *  - Logs a 'lead_created' activity for leads that have none, so timelines aren't empty
 * Safe to run more than once.   Usage: node scripts/migrateToV2.js
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Lead from '../src/models/Lead.js';
import User from '../src/models/User.js';
import Activity from '../src/models/Activity.js';
import Settings from '../src/models/Settings.js';

dotenv.config();

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/bhakti_kunj');
  console.log('Connected');

  const u = await User.updateMany({ isActive: { $exists: false } }, { $set: { isActive: true } });
  console.log(`Users marked active: ${u.modifiedCount}`);

  const defaults = [
    ['priority', 'Medium'], ['tags', []], ['dealValue', 0], ['callCount', 0], ['enquiryCount', 1],
    ['assignedUser', null], ['nextFollowUpAt', null], ['lastContactedAt', null],
  ];
  for (const [field, value] of defaults) {
    const r = await Lead.updateMany({ [field]: { $exists: false } }, { $set: { [field]: value } });
    if (r.modifiedCount) console.log(`Leads given default ${field}: ${r.modifiedCount}`);
  }

  // Link free-text owners to real users
  const users = await User.find();
  const byKey = new Map();
  users.forEach((x) => {
    byKey.set(x.username.toLowerCase(), x);
    if (x.name) byKey.set(x.name.toLowerCase(), x);
  });
  const names = await Lead.distinct('assignedTo', { assignedUser: null, assignedTo: { $nin: [null, ''] } });
  const unmatched = [];
  for (const name of names) {
    const match = byKey.get(String(name).trim().toLowerCase());
    if (!match) { unmatched.push(name); continue; }
    const r = await Lead.updateMany({ assignedTo: name, assignedUser: null }, { $set: { assignedUser: match._id, assignedTo: match.name || match.username } });
    console.log(`Linked ${r.modifiedCount} lead(s) "${name}" → @${match.username}`);
  }
  if (unmatched.length) {
    console.log(`\nNo user found for these owner names (create them in Team with the same username, then re-run):\n  ${unmatched.join('\n  ')}`);
  }

  // Seed timeline entries
  const withActivity = new Set((await Activity.distinct('lead')).map(String));
  const leads = await Lead.find().select('_id source createdAt');
  const docs = leads.filter((l) => !withActivity.has(String(l._id))).map((l) => ({
    lead: l._id, type: 'lead_created', userName: 'System', message: `Lead created (source: ${l.source})`,
    occurredAt: l.createdAt, createdAt: l.createdAt,
  }));
  if (docs.length) await Activity.insertMany(docs);
  console.log(`Timeline entries created: ${docs.length}`);

  // Make sure every stage used by existing leads exists in Settings
  const settings = await Settings.get();
  const used = await Lead.distinct('leadStatus');
  const missing = used.filter((s) => s && !settings.stages.some((st) => st.name === s));
  if (missing.length) {
    missing.forEach((name) => settings.stages.push({ name, color: '#71717A', category: 'open' }));
    await settings.save();
    console.log(`Added missing stages: ${missing.join(', ')}`);
  }
  const usedSources = await Lead.distinct('source');
  const newSources = usedSources.filter((s) => s && !settings.sources.includes(s));
  if (newSources.length) { settings.sources.push(...newSources); await settings.save(); console.log(`Added sources: ${newSources.join(', ')}`); }

  console.log('\nMigration complete.');
  await mongoose.disconnect();
};

run().catch((e) => { console.error(e); process.exit(1); });
