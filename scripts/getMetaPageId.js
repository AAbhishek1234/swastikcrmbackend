import dotenv from 'dotenv';
dotenv.config();

const token = process.env.META_ACCESS_TOKEN;

if (!token || token.startsWith('your_')) {
  console.error('\x1b[31m[ERROR]\x1b[0m  META_ACCESS_TOKEN is missing in .env');
  process.exit(1);
}

console.log('\x1b[36m[INFO]\x1b[0m   Fetching pages linked to your access token...\n');

const res = await fetch(
  `https://graph.facebook.com/v23.0/me/accounts?fields=id,name,category&access_token=${token}`
);
const data = await res.json();

if (data.error) {
  console.error('\x1b[31m[ERROR]\x1b[0m ', data.error.message);
  process.exit(1);
}

if (!data.data?.length) {
  console.log('\x1b[33m[WARN]\x1b[0m   No pages found for this token.');
  process.exit(0);
}

console.log('\x1b[32m[OK]\x1b[0m     Pages found:\n');
data.data.forEach((page) => {
  console.log(`  Name     : ${page.name}`);
  console.log(`  Category : ${page.category}`);
  console.log(`\x1b[32m  Page ID  : ${page.id}\x1b[0m`);
  console.log('');
});

console.log('\x1b[36m[INFO]\x1b[0m   Copy the Page ID above and add it to your .env as:');
console.log('         META_PAGE_ID=<your_page_id>\n');
