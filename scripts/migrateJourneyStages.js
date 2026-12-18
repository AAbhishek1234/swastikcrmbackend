/**
 * Moves an existing database to the OPD / IPD patient journey and the Insurance / EMI / Cash payment modes.
 *  - Settings: stages become the current defaults (custom stages that are not being renamed are kept at the end)
 *  - Settings: payment modes become Insurance, EMI, Cash
 *  - Leads on an old stage move to the new one (Appointment Booked → OPD Schedule, …)
 *  - Leads' payment mode is mapped (Cash / Self-pay → Cash, …); "N/A" is cleared so it is asked again.
 *    Any other value (e.g. a govt. scheme) is left as it is and listed.
 * Lead history keeps the old stage names: it records what happened at the time.
 * Safe to run more than once.
 * Usage: npm run migrate:journey      (add --dry-run to only print what would change)
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import Lead from '../src/models/Lead.js';
import Settings from '../src/models/Settings.js';
import { DEFAULT_STAGES, DEFAULT_PAYMENT_MODES, OLD_STAGE_MAP, OLD_PAYMENT_MAP } from '../src/config/eyeCare.js';

const DRY = process.argv.includes('--dry-run');

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/bhakti_kunj');
  console.log(`Connected to ${mongoose.connection.host}/${mongoose.connection.name}${DRY ? ' (dry run — nothing is saved)' : ''}`);

  const settings = await Settings.get();
  const defaultNames = new Set(DEFAULT_STAGES.map((s) => s.name));
  const customStages = settings.stages
    .filter((s) => !defaultNames.has(s.name) && !OLD_STAGE_MAP[s.name])
    .map((s) => ({ name: s.name, color: s.color, category: s.category }));
  const stages = [...DEFAULT_STAGES, ...customStages];
  console.log('Stages:', stages.map((s) => s.name).join(' → '));
  if (customStages.length) console.log('  kept custom stages:', customStages.map((s) => s.name).join(', '));

  // Leads on an old stage
  for (const [from, to] of Object.entries(OLD_STAGE_MAP)) {
    const count = await Lead.countDocuments({ leadStatus: from });
    if (!count) continue;
    console.log(`Stage "${from}" → "${to}": ${count} lead(s)`);
    if (!DRY) await Lead.updateMany({ leadStatus: from }, { $set: { leadStatus: to } });
  }
  const known = new Set(stages.map((s) => s.name));
  const unknown = (await Lead.distinct('leadStatus')).filter((s) => !known.has(s) && !OLD_STAGE_MAP[s]);
  if (unknown.length) console.log('  WARNING: leads on stages that are not configured:', unknown.join(', '));

  // Payment modes on leads
  for (const [from, to] of Object.entries(OLD_PAYMENT_MAP)) {
    const count = await Lead.countDocuments({ paymentMode: from });
    if (!count) continue;
    console.log(`Payment "${from}" → "${to}": ${count} lead(s)`);
    if (!DRY) await Lead.updateMany({ paymentMode: from }, { $set: { paymentMode: to } });
  }
  const na = await Lead.countDocuments({ paymentMode: 'N/A' });
  if (na) {
    console.log(`Payment "N/A" cleared (will be asked on next stage change): ${na} lead(s)`);
    if (!DRY) await Lead.updateMany({ paymentMode: 'N/A' }, { $set: { paymentMode: '' } });
  }
  const others = (await Lead.distinct('paymentMode'))
    .filter((p) => p && !DEFAULT_PAYMENT_MODES.includes(p) && !OLD_PAYMENT_MAP[p] && p !== 'N/A');
  if (others.length) console.log('  Left unchanged (not Insurance/EMI/Cash):', others.join(', '));

  console.log('Payment modes:', DEFAULT_PAYMENT_MODES.join(', '));
  if (!DRY) {
    settings.stages = stages;
    settings.paymentModes = DEFAULT_PAYMENT_MODES;
    settings.updatedAt = new Date();
    await settings.save();
  }

  console.log(DRY ? 'Dry run finished — run without --dry-run to apply.' : 'Done.');
  await mongoose.disconnect();
};

run().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect();
  process.exit(1);
});
