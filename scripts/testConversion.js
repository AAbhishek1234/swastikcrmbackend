import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Lead from '../src/models/Lead.js';
import metaService from '../src/services/metaService.js';

dotenv.config();

const log = {
  info: (msg) => console.log(`\x1b[36m[TEST]\x1b[0m ${msg}`),
  success: (msg) => console.log(`\x1b[32m[SUCCESS]\x1b[0m ${msg}`),
  error: (msg) => console.log(`\x1b[31m[ERROR]\x1b[0m ${msg}`),
  divider: () => console.log('\x1b[90m--------------------------------------------------\x1b[0m'),
};

const run = async () => {
  log.divider();
  log.info('Connecting to MongoDB...');
  await mongoose.connect(process.env.MONGODB_URI);
  log.success('Connected.');

  const lead = await Lead.findOne({ source: 'Meta' }).sort({ createdAt: -1 });

  if (!lead) {
    log.error('No Meta lead found in DB. Submit a test lead first via Lead Ads Testing Tool.');
    await mongoose.disconnect();
    return;
  }

  log.divider();
  log.info(`Found lead: "${lead.name}" | Phone: ${lead.phone} | LeadgenID: ${lead.metaLeadgenId}`);
  log.info('Calling Meta Conversions API (notifyMetaConversion)...');
  log.divider();

  await metaService.notifyMetaConversion(lead);

  log.divider();
  log.success('Done. Check logs above for Meta API response.');
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
