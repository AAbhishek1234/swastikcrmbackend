import dotenv from 'dotenv';

dotenv.config();

const log = {
  info: (msg) => console.log(`\x1b[36m[SUBSCRIPTION CHECK]\x1b[0m ${msg}`),
  success: (msg) => console.log(`\x1b[32m[SUBSCRIPTION CHECK SUCCESS]\x1b[0m ${msg}`),
  warning: (msg) => console.log(`\x1b[33m[SUBSCRIPTION CHECK WARNING]\x1b[0m ${msg}`),
  error: (msg) => console.log(`\x1b[31m[SUBSCRIPTION CHECK ERROR]\x1b[0m ${msg}`),
  divider: () => console.log('\x1b[90m--------------------------------------------------\x1b[0m'),
};

const checkActiveSubscriptions = async () => {
  log.divider();
  log.info('Starting Webhook Subscription Active Check...');

  const accessToken = process.env.META_ACCESS_TOKEN;

  if (!accessToken || accessToken.startsWith('EAAB_dummy')) {
    log.error('❌ META_ACCESS_TOKEN is missing or is the dummy token placeholder in .env.');
    return;
  }

  try {
    // 1. Fetch Pages managed by the User Token
    log.info('Fetching Facebook Pages managed by your token...');
    const pagesUrl = `https://graph.facebook.com/v23.0/me/accounts?fields=id,name,access_token,tasks&access_token=${accessToken}`;
    
    const pagesRes = await fetch(pagesUrl);
    const pagesData = await pagesRes.json();

    if (!pagesRes.ok) {
      log.error('❌ Failed to fetch page accounts. Please check if your token is valid or expired.');
      console.log(pagesData);
      return;
    }

    const pages = pagesData.data || [];

    if (pages.length === 0) {
      log.warning('⚠️ No Facebook Pages found associated with this user access token.');
      log.warning('   Please verify Shivam Jha has Admin or Editor permissions on the Bhakti Kunj Facebook Page.');
      return;
    }

    log.success(`✅ Found ${pages.length} Facebook Page(s) managed by this account.`);
    log.divider();

    // 2. Loop through each Page and check subscribed webhooks
    for (const page of pages) {
      log.info(`Checking Webhook Subscriptions for Page: "${page.name}" (ID: ${page.id})...`);
      
      const subUrl = `https://graph.facebook.com/v23.0/${page.id}/subscribed_apps?access_token=${page.access_token}`;
      const subRes = await fetch(subUrl);
      const subData = await subRes.json();

      if (!subRes.ok) {
        log.error(`   ❌ Failed to query subscriptions for Page: "${page.name}".`);
        console.log(subData);
        continue;
      }

      const subscriptions = subData.data || [];

      if (subscriptions.length === 0) {
        log.warning(`   ⚠️ Page "${page.name}" has ZERO active App Webhook Subscriptions.`);
        log.warning(`      Tip: You must subscribe this Page to your App's webhooks.`);
        log.warning('      How: Go to your App Dashboard -> Webhooks -> Page Subscriptions and click "Subscribe to Page".');
      } else {
        log.success(`   ✅ Found active app subscription(s) for "${page.name}":`);
        
        let leadgenActive = false;

        subscriptions.forEach((sub) => {
          const fields = sub.subscribed_fields || [];
          log.info(`      • App Name: "${sub.name}" (App ID: ${sub.id})`);
          log.info(`        Subscribed Fields: [${fields.join(', ')}]`);

          if (fields.includes('leadgen')) {
            leadgenActive = true;
          }
        });

        if (leadgenActive) {
          log.success(`   🎉 BHAKTI KUNJ CRM WEBHOOK IS FULLY ACTIVE AND SUBSCRIBED FOR LEAD INGESTION!`);
        } else {
          log.warning(`   ⚠️ App is subscribed, but the "leadgen" (Lead Ads) field is missing from subscribed fields.`);
          log.warning('      Tip: Ensure "leadgen" is checked under Webhooks -> Page settings in the Meta Developer Portal.');
        }
      }
      log.divider();
    }

  } catch (error) {
    log.error(`❌ Hook query crashed: ${error.message}`);
  }
};

checkActiveSubscriptions();
