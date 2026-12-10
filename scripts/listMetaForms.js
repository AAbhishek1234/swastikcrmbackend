import dotenv from 'dotenv';
dotenv.config();

const GRAPH_VERSION = 'v23.0';
const { META_ACCESS_TOKEN, META_PAGE_ID } = process.env;

if (!META_ACCESS_TOKEN || META_ACCESS_TOKEN.startsWith('your_')) {
  console.error('\x1b[31m[ERROR]\x1b[0m  META_ACCESS_TOKEN missing in .env');
  process.exit(1);
}
if (!META_PAGE_ID) {
  console.error('\x1b[31m[ERROR]\x1b[0m  META_PAGE_ID missing in .env');
  process.exit(1);
}

async function graphGet(path, params = {}) {
  const qs = new URLSearchParams({ access_token: META_ACCESS_TOKEN, ...params });
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${path}?${qs}`);
  const data = await res.json();
  if (data.error) throw new Error(`[${data.error.code}] ${data.error.message}`);
  return data;
}

// Exchange user token → page token
async function getPageToken() {
  const data = await graphGet('me/accounts', { fields: 'id,name,access_token' });
  const page = (data.data || []).find((p) => p.id === META_PAGE_ID);
  if (!page) throw new Error(`Page ${META_PAGE_ID} not found in /me/accounts`);
  return page.access_token;
}

const pageToken = await getPageToken();

// Fetch all forms with lead count
async function fetchForms(token) {
  const forms = [];
  let data = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${META_PAGE_ID}/leadgen_forms?` +
    new URLSearchParams({
      access_token: token,
      fields: 'id,name,status,leads_count,created_time',
      limit: 100,
    })
  ).then((r) => r.json());

  forms.push(...(data.data || []));

  while (data.paging?.next) {
    const after = new URL(data.paging.next).searchParams.get('after');
    data = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${META_PAGE_ID}/leadgen_forms?` +
      new URLSearchParams({ access_token: token, fields: 'id,name,status,leads_count,created_time', limit: 100, after })
    ).then((r) => r.json());
    forms.push(...(data.data || []));
  }

  return forms;
}

const forms = await fetchForms(pageToken);

// Optional keyword filter from CLI: node scripts/listMetaForms.js realestate
const keyword = process.argv[2]?.toLowerCase() || '';

const filtered = keyword
  ? forms.filter((f) => f.name.toLowerCase().includes(keyword))
  : forms;

console.log('\n\x1b[36m' + '─'.repeat(80) + '\x1b[0m');
console.log(
  keyword
    ? `\x1b[36m  Lead Gen Forms  —  filter: "${keyword}"  (${filtered.length} of ${forms.length} total)\x1b[0m`
    : `\x1b[36m  All Lead Gen Forms  (${forms.length} total)\x1b[0m`
);
console.log('\x1b[36m' + '─'.repeat(80) + '\x1b[0m\n');

if (!filtered.length) {
  console.log('  No forms found.\n');
  process.exit(0);
}

filtered.forEach((form, i) => {
  const date = form.created_time
    ? new Date(form.created_time).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
  const statusColor = form.status === 'ACTIVE' ? '\x1b[32m' : '\x1b[33m';

  console.log(`  \x1b[1m${i + 1}. ${form.name}\x1b[0m`);
  console.log(`     Form ID   : \x1b[33m${form.id}\x1b[0m`);
  console.log(`     Status    : ${statusColor}${form.status}\x1b[0m`);
  console.log(`     Leads     : \x1b[32m${form.leads_count ?? '—'}\x1b[0m`);
  console.log(`     Created   : ${date}`);
  console.log('');
});

console.log('\x1b[90m  Tip: sync a specific form by adding META_FORM_IDS=id1,id2 support to syncMetaLeads.js\x1b[0m\n');
