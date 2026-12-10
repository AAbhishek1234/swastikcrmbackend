import crypto from 'crypto';
import logger from '../config/logger.js';
import { ForbiddenError } from '../utils/errorHandler.js';

/**
 * Express middleware to verify Facebook X-Hub-Signature-256 headers.
 * Meta hashes the raw request body with your App Secret using HMAC SHA256.
 */
const verifyMetaSignature = (req, res, next) => {
  try {
    const signatureHeader = req.headers['x-hub-signature-256'];
    const appSecret = process.env.META_APP_SECRET;

    if (!appSecret) {
      logger.warn('META_APP_SECRET is not configured. Webhook signature validation skipped!');
      return next();
    }

    // Skip signature verification ONLY in local dev if signature header is missing and config allows
    if (process.env.NODE_ENV === 'development' && !signatureHeader) {
      logger.warn('Skipping webhook signature verification in DEVELOPMENT mode because header is missing.');
      return next();
    }

    if (!signatureHeader) {
      logger.error('Webhook signature validation failed: X-Hub-Signature-256 header is missing.');
      throw new ForbiddenError('Meta signature verification failed: Missing signature header');
    }

    // signatureHeader looks like: sha256=abc123xyz...
    const parts = signatureHeader.split('=');
    if (parts.length !== 2 || parts[0] !== 'sha256') {
      logger.error(`Webhook signature validation failed: Invalid header format "${signatureHeader}"`);
      throw new ForbiddenError('Meta signature verification failed: Invalid signature format');
    }

    const expectedSignature = parts[1];

    if (!req.rawBody) {
      logger.error('Webhook signature validation failed: rawBody buffer not found on request object.');
      throw new ForbiddenError('Meta signature verification failed: Request body raw payload unavailable');
    }

    // Calculate actual signature using raw body buffer
    const calculatedSignature = crypto
      .createHmac('sha256', appSecret)
      .update(req.rawBody)
      .digest('hex');

    // Secure timing-safe comparison to prevent timing attacks
    const isMatched = crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'hex'),
      Buffer.from(calculatedSignature, 'hex')
    );

    if (!isMatched) {
      logger.error(`Webhook signature mismatch. Expected: ${expectedSignature}, Calculated: ${calculatedSignature}`);
      throw new ForbiddenError('Meta signature verification failed: Signature mismatch');
    }

    logger.info('✅ Meta Webhook signature verified successfully.');
    next();
  } catch (error) {
    next(error);
  }
};

export default verifyMetaSignature;
