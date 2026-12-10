import dotenv from 'dotenv';

dotenv.config();

const log = {
  info: (msg) => console.log(`\x1b[36m[APP SUBSCRIBE]\x1b[0m ${msg}`),
  success: (msg) => console.log(`\x1b[32m[APP SUBSCRIBE SUCCESS]\x1b[0m ${msg}`),
  error: (msg) => console.log(`\x1b[31m[APP SUBSCRIBE ERROR]\x1b[0m ${msg}`),
  divider: () => console.log('\x1b[90m--------------------------------------------------\x1b[0m'),
};

const CALLBACK_URL = 'https://api.bhaktivillas.com/webhook/meta';

const subscribeAppToLeadgen = async () => {
  log.divider();
  log.info('Subscribing app to leadgen webhook field at app-level...');

  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  const verifyToken = process.env.META_VERIFY_TOKEN;

  if (!appId || !appSecret || !verifyToken) {
    log.error('❌ Missing META_APP_ID, META_APP_SECRET, or META_VERIFY_TOKEN in .env');
    return;
  }

  const appAccessToken = `${appId}|${appSecret}`;

  const url = `https://graph.facebook.com/v23.0/${appId}/subscriptions`;
  const params = new URLSearchParams({
    object: 'page',
    fields: 'leadgen',
    callback_url: CALLBACK_URL,
    verify_token: verifyToken,
    access_token: appAccessToken,
  });

  log.info(`Calling POST ${url}`);
  log.info(`Callback URL: ${CALLBACK_URL}`);
  log.info(`Fields: leadgen`);

  try {
    const response = await fetch(url, {
      method: 'POST',
      body: params,
    });

    const data = await response.json();

    log.divider();

    if (data.success === true) {
      log.success('🎉 App successfully subscribed to leadgen events!');
      log.success('Meta will now send POST webhook events to your callback URL when a lead is submitted.');
    } else {
      log.error('❌ Subscription failed. Response from Meta:');
      console.log(data);
    }
  } catch (err) {
    log.error(`❌ Request failed: ${err.message}`);
  }

  log.divider();
};

subscribeAppToLeadgen();
