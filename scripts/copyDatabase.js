/**
 * Copies every collection (documents + indexes) from one MongoDB database to another,
 * e.g. from the local database to MongoDB Atlas. Document _ids are kept, so all links
 * between leads, tasks, activities and users stay intact.
 *
 * Usage:
 *   node scripts/copyDatabase.js "<from-uri>" "<to-uri>" [--dry-run] [--force]
 * Refuses to write into a target that already has data unless --force is given
 * (with --force, target collections that exist in the source are emptied first).
 */
import { MongoClient } from 'mongodb';

const [from, to] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const DRY = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');
if (!from || !to) { console.error('Usage: node scripts/copyDatabase.js "<from-uri>" "<to-uri>" [--dry-run] [--force]'); process.exit(1); }
const hide = (u) => u.replace(/\/\/([^:]+):[^@]+@/, '//$1:****@');

(async () => {
  const src = await MongoClient.connect(from);
  const dst = await MongoClient.connect(to);
  const sdb = src.db(); const ddb = dst.db();
  console.log(`From: ${hide(from)} (db "${sdb.databaseName}")\nTo:   ${hide(to)} (db "${ddb.databaseName}")\n`);

  const cols = (await sdb.listCollections({ type: 'collection' }).toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.'));
  const existing = {};
  for (const c of (await ddb.listCollections().toArray()).map((x) => x.name)) existing[c] = await ddb.collection(c).countDocuments();
  const busy = Object.entries(existing).filter(([, n]) => n > 0);
  if (busy.length && !FORCE) {
    console.error(`Target already has data: ${busy.map(([c, n]) => `${c}=${n}`).join(', ')}.\nNothing copied. Re-run with --force to replace those collections.`);
    process.exit(2);
  }

  for (const name of cols) {
    const docs = await sdb.collection(name).find().toArray();
    const indexes = (await sdb.collection(name).indexes()).filter((i) => i.name !== '_id_');
    console.log(`${name.padEnd(14)} ${String(docs.length).padStart(5)} docs, ${indexes.length} index(es)${DRY ? '  [dry run]' : ''}`);
    if (DRY) continue;
    const col = ddb.collection(name);
    if (existing[name]) await col.deleteMany({});
    if (docs.length) await col.insertMany(docs, { ordered: true });
    for (const { key, name: iname, v, ns, ...opts } of indexes) await col.createIndex(key, { name: iname, ...opts });
  }

  if (!DRY) {
    console.log('\nCheck (source -> target):');
    for (const name of cols) {
      const a = await sdb.collection(name).countDocuments(); const b = await ddb.collection(name).countDocuments();
      console.log(`  ${name.padEnd(14)} ${a} -> ${b} ${a === b ? 'OK' : 'MISMATCH'}`);
    }
  }
  await src.close(); await dst.close();
})().catch((e) => { console.error('Copy failed:', e.message); process.exit(1); });
