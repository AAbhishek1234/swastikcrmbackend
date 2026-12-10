import dotenv from 'dotenv';

dotenv.config();

const log = {
  info: (msg) => console.log(`\x1b[36m[META VERIFICATION]\x1b[0m ${msg}`),
  success: (msg) => console.log(`\x1b[32m[META VERIFICATION SUCCESS]\x1b[0m ${msg}`),
  warning: (msg) => console.log(`\x1b[33m[META VERIFICATION WARNING]\x1b[0m ${msg}`),
  error: (msg) => console.log(`\x1b[31m[META VERIFICATION ERROR]\x1b[0m ${msg}`),
  divider: () => console.log('\x1b[90m--------------------------------------------------\x1b[0m'),
};

const verifyCredentials = async () => {
  log.divider();
  log.info('Checking Meta credentials configured in backend/.env...');
  
  const appSecret = process.env.META_APP_SECRET;
  const verifyToken = process.env.META_VERIFY_TOKEN;
  const accessToken = process.env.META_ACCESS_TOKEN;

  let hasErrors = false;

  // 1. Verify environment variables are present
  if (!appSecret) {
    log.error('❌ META_APP_SECRET is missing from .env');
    hasErrors = true;
  } else {
    log.success(`✅ META_APP_SECRET is set (${appSecret.substring(0, 4)}...${appSecret.substring(appSecret.length - 4)})`);
  }

  if (!verifyToken) {
    log.error('❌ META_VERIFY_TOKEN is missing from .env');
    hasErrors = true;
  } else {
    log.success(`✅ META_VERIFY_TOKEN is set ("${verifyToken}")`);
  }

  if (!accessToken) {
    log.error('❌ META_ACCESS_TOKEN is missing from .env');
    hasErrors = true;
  } else if (accessToken.startsWith('EAAB_dummy')) {
    log.warning('⚠️ META_ACCESS_TOKEN is still set to the dummy placeholder!');
    hasErrors = true;
  } else {
    log.success(`✅ META_ACCESS_TOKEN is set (${accessToken.substring(0, 10)}...${accessToken.substring(accessToken.length - 10)})`);
  }

  if (hasErrors) {
    log.divider();
    log.error('❌ Credential check failed. Please resolve the issues in backend/.env first.');
    return;
  }

  log.divider();
  log.info('Testing Meta Access Token validity via Facebook Graph API...');

  try {
    // Check basic token user info
    const meUrl = `https://graph.facebook.com/v23.0/me?fields=id,name&access_token=${accessToken}`;
    log.info('Fetching token identity from /me endpoint...');
    
    const meResponse = await fetch(meUrl);
    const meData = await meResponse.json();

    if (!meResponse.ok) {
      log.error(`❌ Graph API token check failed!`);
      console.log(meData);
      log.divider();
      log.warning('TIPS:');
      log.warning('1. Make sure your META_ACCESS_TOKEN has not expired.');
      log.warning('2. Ensure your terminal has an active internet connection.');
      return;
    }

    log.success(`🎉 SUCCESS! Access Token is VALID.`);
    log.info(`Owner Name: "${meData.name}"`);
    log.info(`Owner ID  : ${meData.id}`);

    // Try to retrieve associated Facebook Pages to ensure page subscription permissions are active
    log.divider();
    log.info('Fetching associated Facebook Pages and details from /me/accounts...');
    
    const accountsUrl = `https://graph.facebook.com/v23.0/me/accounts?fields=id,name,access_token,tasks&access_token=${accessToken}`;
    const accountsResponse = await fetch(accountsUrl);
    
    if (accountsResponse.ok) {
      const accountsData = await accountsResponse.json();
      const pages = accountsData.data || [];
      
      if (pages.length === 0) {
        log.warning('⚠️ No Facebook Pages are associated with this token.');
        log.warning('   Ensure this token is generated for a user who is an Admin/Editor of the targeted Facebook page.');
      } else {
        log.success(`✅ Found ${pages.length} Facebook Page(s) associated with this account:`);
        pages.forEach((page, idx) => {
          log.info(`   ${idx + 1}. Page Name: "${page.name}" (ID: ${page.id})`);
          if (page.tasks) {
            log.info(`      Permissions: ${page.tasks.join(', ')}`);
          }
        });
      }
    } else {
      log.warning('⚠️ Could not fetch associated page accounts. The token might be a specific Page Access Token instead of a User Token (which is also perfectly fine!).');
    }

    log.divider();
    log.success('🚀 META INTEGRATION IS PROPERLY CONFIGURED!');
    log.info('Next steps:');
    log.info('1. Set up the webhook Callback URL in your Facebook App dashboard:');
    log.info('   Callback URL: https://tim-undistracting-snodly.ngrok-free.app/webhook/meta');
    log.info(`   Verify Token: ${verifyToken}`);
    log.info('2. Go to the Meta Lead Ads Testing Tool to send a real test lead:');
    log.info('   https://developers.facebook.com/tools/lead-ads-testing');

  } catch (err) {
    log.divider();
    log.error(`❌ Connection test crashed: ${err.message}`);
  }
};

verifyCredentials();
