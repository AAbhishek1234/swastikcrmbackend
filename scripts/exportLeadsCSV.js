/**
 * exportLeadsCSV.js
 * Fetches all leads from all lead gen forms on both pages
 * and writes them to a CSV file in the scripts/ directory.
 *
 * Usage:  node scripts/exportLeadsCSV.js
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

const GRAPH_VERSION = 'v23.0';
const ACCESS_TOKEN = process.env.META_ACCESS_TOKEN;

const PAGE_IDS = [
  { id: '1015689061635262', label: 'Thikana360' },
  { id: '1048504291682053', label: 'Bhakti Kunj' },
];

const log = {
  info:    (m) => console.log(`\x1b[36m[INFO]\x1b[0m  ${m}`),
  success: (m) => console.log(`\x1b[32m[OK]\x1b[0m    ${m}`),
  warn:    (m) => console.log(`\x1b[33m[WARN]\x1b[0m  ${m}`),
  error:   (m) => console.log(`\x1b[31m[ERR]\x1b[0m   ${m}`),
};

async function graphGet(path, params = {}, tokenOverride = null) {
  const qs = new URLSearchParams({
    access_token: tokenOverride || ACCESS_TOKEN,
    ...params,
  });
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${path}?${qs}`);
  const data = await res.json();
  if (data.error) throw new Error(`[${data.error.code}] ${data.error.message}`);
  return data;
}

// Exchange user token → page access token
async function getPageToken(pageId) {
  const data = await graphGet('me/accounts', { fields: 'id,name,access_token' });
  const page = (data.data || []).find((p) => p.id === pageId);
  if (!page) return null;
  return page.access_token;
}

// Fetch all lead gen forms for a page
async function fetchForms(pageId, pageToken) {
  const forms = [];
  let cursor = null;

  do {
    const params = {
      access_token: pageToken,
      fields: 'id,name,status,leads_count,created_time',
      limit: 100,
    };
    if (cursor) params.after = cursor;

    const data = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/leadgen_forms?` +
      new URLSearchParams(params)
    ).then((r) => r.json());

    if (data.error) throw new Error(`[${data.error.code}] ${data.error.message}`);
    forms.push(...(data.data || []));
    cursor = data.paging?.cursors?.after && data.paging?.next ? data.paging.cursors.after : null;
  } while (cursor);

  return forms;
}

// Fetch all leads for a form (paginated)
async function fetchLeads(formId, pageToken) {
  const leads = [];
  let cursor = null;

  do {
    const params = {
      access_token: pageToken,
      fields: 'id,created_time,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,is_organic,platform,field_data',
      limit: 100,
    };
    if (cursor) params.after = cursor;

    const data = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${formId}/leads?` +
      new URLSearchParams(params)
    ).then((r) => r.json());

    if (data.error) throw new Error(`[${data.error.code}] ${data.error.message}`);
    leads.push(...(data.data || []));
    cursor = data.paging?.cursors?.after && data.paging?.next ? data.paging.cursors.after : null;
  } while (cursor);

  return leads;
}

// Flatten field_data array into a key→value map
function flattenFields(fieldData = []) {
  const out = {};
  for (const f of fieldData) {
    out[f.name] = (f.values || []).join(', ');
  }
  return out;
}

// Escape a CSV cell
function csvCell(val) {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

// --- MAIN ---
async function main() {
  if (!ACCESS_TOKEN || ACCESS_TOKEN.startsWith('your_')) {
    log.error('META_ACCESS_TOKEN missing in .env');
    process.exit(1);
  }

  const allRows = [];
  // Collect all unique field_data keys across all leads
  const extraFieldKeys = new Set();

  for (const { id: pageId, label } of PAGE_IDS) {
    log.info(`Processing page: ${label} (${pageId})`);

    let pageToken;
    try {
      pageToken = await getPageToken(pageId);
      if (!pageToken) {
        log.warn(`  No access token found for page ${pageId} — skipping`);
        continue;
      }
      log.success(`  Page token obtained`);
    } catch (e) {
      log.warn(`  Could not get page token for ${pageId}: ${e.message}`);
      continue;
    }

    let forms;
    try {
      forms = await fetchForms(pageId, pageToken);
      log.info(`  Found ${forms.length} form(s)`);
    } catch (e) {
      log.warn(`  Could not fetch forms for ${pageId}: ${e.message}`);
      continue;
    }

    for (const form of forms) {
      log.info(`  → Form: "${form.name}" (${form.id}) — ${form.leads_count ?? '?'} leads`);

      let leads;
      try {
        leads = await fetchLeads(form.id, pageToken);
        log.success(`    Fetched ${leads.length} lead(s)`);
      } catch (e) {
        log.warn(`    Could not fetch leads: ${e.message}`);
        continue;
      }

      for (const lead of leads) {
        const fields = flattenFields(lead.field_data);
        for (const k of Object.keys(fields)) extraFieldKeys.add(k);

        allRows.push({
          id: lead.id,
          created_time: lead.created_time,
          form_id: lead.form_id || form.id,
          form_name: form.name,
          page: label,
          ad_id: lead.ad_id || '',
          ad_name: lead.ad_name || '',
          adset_id: lead.adset_id || '',
          adset_name: lead.adset_name || '',
          campaign_id: lead.campaign_id || '',
          campaign_name: lead.campaign_name || '',
          is_organic: lead.is_organic ?? '',
          platform: lead.platform || '',
          _fields: fields,
        });
      }
    }
  }

  if (!allRows.length) {
    log.warn('No leads found across any form/page.');
    process.exit(0);
  }

  // Build CSV
  const extraKeys = [...extraFieldKeys].sort();
  const headers = [
    'id', 'created_time', 'page', 'form_name', 'form_id',
    'campaign_name', 'campaign_id', 'adset_name', 'adset_id',
    'ad_name', 'ad_id', 'platform', 'is_organic',
    ...extraKeys,
  ];

  const csvLines = [headers.map(csvCell).join(',')];

  for (const row of allRows) {
    const cells = [
      row.id,
      row.created_time,
      row.page,
      row.form_name,
      row.form_id,
      row.campaign_name,
      row.campaign_id,
      row.adset_name,
      row.adset_id,
      row.ad_name,
      row.ad_id,
      row.platform,
      row.is_organic,
      ...extraKeys.map((k) => row._fields[k] || ''),
    ];
    csvLines.push(cells.map(csvCell).join(','));
  }

  const csv = csvLines.join('\n');

  const outFile = path.join(
    __dirname,
    `../leads_export_${new Date().toISOString().slice(0, 10)}.csv`
  );
  fs.writeFileSync(outFile, csv, 'utf8');

  log.success(`\n  ✅ ${allRows.length} leads exported → ${outFile}\n`);
}

main().catch((e) => {
  log.error(e.message);
  process.exit(1);
});
