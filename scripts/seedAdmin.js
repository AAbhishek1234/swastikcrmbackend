import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../src/models/User.js';

// Resolve directory paths to load .env from the parent directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI;

const log = {
  info: (msg) => console.log(`\x1b[36m[SEED INFO]\x1b[0m ${msg}`),
  success: (msg) => console.log(`\x1b[32m[SEED SUCCESS]\x1b[0m ${msg}`),
  error: (msg) => console.log(`\x1b[31m[SEED ERROR]\x1b[0m ${msg}`),
};

async function seedAdmin() {
  if (!MONGODB_URI) {
    log.error('MONGODB_URI is not defined in your .env file!');
    process.exit(1);
  }

  log.info(`Connecting to MongoDB...`);
  
  try {
    await mongoose.connect(MONGODB_URI);
    log.success('Database connected successfully.');

    const adminUsername = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
    const adminPassword = process.argv[2] || process.env.ADMIN_PASSWORD || '';
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@bhaktikunj.com';
    const reset = process.argv.includes('--reset');

    if (adminPassword.length < 8 || adminPassword.startsWith('--')) {
      log.error('Give a password of at least 8 characters: npm run db:seed -- "<password>"  (or set ADMIN_PASSWORD in .env)');
      return;
    }

    log.info(`Checking if user "${adminUsername}" already exists...`);
    const existingUser = await User.findOne({ username: adminUsername });

    if (existingUser) {
      if (!reset) {
        log.info(`User "${adminUsername}" already exists. Nothing changed. Add --reset to set a new password.`);
        return;
      }
      existingUser.password = adminPassword; // Pre-save hook hashes it automatically
      existingUser.isActive = true;
      await existingUser.save();
      log.success(`Password for "${adminUsername}" has been reset.`);
    } else {
      log.info(`Seeding a fresh administrator user: "${adminUsername}"...`);
      const newAdmin = new User({
        username: adminUsername,
        name: 'Administrator',
        password: adminPassword,
        email: adminEmail,
        role: 'admin',
      });
      await newAdmin.save();
      log.success(`Administrator "${adminUsername}" created (${adminEmail}). Sign in with the password you supplied.`);
    }
  } catch (error) {
    log.error(`Seeding crashed: ${error.message}`);
  } finally {
    log.info('Closing database connection...');
    await mongoose.disconnect();
    log.success('Database connection closed cleanly.');
  }
}

seedAdmin();
