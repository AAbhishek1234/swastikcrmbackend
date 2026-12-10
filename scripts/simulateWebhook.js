import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const PORT = process.env.PORT || 5000;
const BASE_URL = `http://localhost:${PORT}`;
const APP_SECRET = process.env.META_APP_SECRET || 'bhakti_secret_xyz123';
const VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || 'bhakti_verify';

const log = {
  info: (msg) => console.log(`\x1b[36m[SIMULATOR INFO]\x1b[0m ${msg}`),
  success: (msg) => console.log(`\x1b[32m[SIMULATOR SUCCESS]\x1b[0m ${msg}`),
  error: (msg) => console.log(`\x1b[31m[SIMULATOR ERROR]\x1b[0m ${msg}`),
  divider: () => console.log('\x1b[90m--------------------------------------------------\x1b[0m'),
};

const runGETVerificationTest = async () => {
  log.divider();
  log.info('Running GET Webhook Verification Test...');
  
  const challenge = 'challenge_token_123456';
  const query = new URLSearchParams({
    'hub.mode': 'subscribe',
    'hub.verify_token': VERIFY_TOKEN,
    'hub.challenge': challenge,
  });

  const url = `${BASE_URL}/webhook/meta?${query.toString()}`;
  log.info(`Sending GET request to: ${url}`);

  try {
    const response = await fetch(url);
    const text = await response.text();

    log.info(`Response Status: ${response.status}`);
    log.info(`Response Text: "${text}"`);

    if (response.status === 200 && text === challenge) {
      log.success('✅ GET Webhook Verification passed successfully!');
      return true;
    } else {
      log.error('❌ GET Webhook Verification failed.');
      return false;
    }
  } catch (error) {
    log.error(`❌ GET request crashed: ${error.message}`);
    return false;
  }
};

const runPOSTEventTest = async () => {
  log.divider();
  log.info('Running POST Webhook Lead Gen Event Test...');

  const payload = {
    object: 'page',
    entry: [
      {
        id: '123456789',
        time: Math.floor(Date.now() / 1000),
        changes: [
          {
            field: 'leadgen',
            value: {
              ad_id: '111111',
              form_id: '222222',
              leadgen_id: '987654321234567', // Triggers mock leadgen detail fetch in Dev mode
              created_time: Math.floor(Date.now() / 1000),
              page_id: '333333',
              adgroup_id: '444444',
            },
          },
        ],
      },
    ],
  };

  const payloadString = JSON.stringify(payload);
  
  // Calculate signature using HMAC-SHA256 and APP_SECRET
  const signature = 'sha256=' + crypto
    .createHmac('sha256', APP_SECRET)
    .update(payloadString)
    .digest('hex');

  const url = `${BASE_URL}/webhook/meta`;
  log.info(`Sending POST request to: ${url}`);
  log.info(`Calculated X-Hub-Signature-256: ${signature}`);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': signature,
      },
      body: payloadString,
    });

    const json = await response.json();

    log.info(`Response Status: ${response.status}`);
    log.info(`Response Body: ${JSON.stringify(json, null, 2)}`);

    if (response.status === 200 && json.success) {
      log.success('✅ POST Webhook Event processed successfully!');
      return true;
    } else {
      log.error('❌ POST Webhook Event failed.');
      return false;
    }
  } catch (error) {
    log.error(`❌ POST request crashed: ${error.message}`);
    return false;
  }
};

const runLeadsRetrievalTest = async () => {
  log.divider();
  log.info('Running GET Leads CRUD Verification Test...');

  const url = `${BASE_URL}/api/leads?status=New`;
  log.info(`Sending GET request to: ${url}`);

  try {
    const response = await fetch(url);
    const json = await response.json();

    log.info(`Response Status: ${response.status}`);
    
    if (response.status === 200 && json.success) {
      const leads = json.data.leads;
      log.success(`✅ Leads API verified successfully! Retrieved ${leads.length} leads.`);
      if (leads.length > 0) {
        const latestLead = leads[0];
        log.info(`Latest Lead Details: Name: "${latestLead.name}", Phone: "${latestLead.phone}", Status: "${latestLead.leadStatus}"`);
      }
      return true;
    } else {
      log.error('❌ Leads API verification failed.');
      return false;
    }
  } catch (error) {
    log.error(`❌ GET Leads request crashed: ${error.message}`);
    return false;
  }
};

const runAllTests = async () => {
  console.log('\n\x1b[35m=== BHAKTI KUNJ CRM Webhook INTEGRATION TESTS ===\x1b[0m\n');
  
  const getPassed = await runGETVerificationTest();
  const postPassed = await runPOSTEventTest();
  
  // Wait a small delay to let database finalize write
  await new Promise((resolve) => setTimeout(resolve, 800));
  
  const retrievalPassed = await runLeadsRetrievalTest();

  log.divider();
  if (getPassed && postPassed && retrievalPassed) {
    console.log('\n\x1b[32m🎉 ALL INTEGRATION FLOW TESTS COMPLETED SUCCESSFULLY! 🎉\x1b[0m\n');
  } else {
    console.log('\n\x1b[31m⚠️  SOME TESTS ENCOUNTERED ERRORS. PLEASE CHECK SERVER LOGS. ⚠️\x1b[0m\n');
  }
};

runAllTests();
