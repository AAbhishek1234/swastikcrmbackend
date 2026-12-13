import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { sendSuccess, sendError } from '../utils/responseFormatter.js';

/** True only on a developer's computer. Render sets RENDER itself, so a wrong NODE_ENV there cannot open test shortcuts. */
export const isLocalDev = () => process.env.NODE_ENV === 'development' && !process.env.RENDER;

// On Render every request comes through Cloudflare, which always overwrites CF-Connecting-IP with the visitor's
// real address. Elsewhere that header could be faked, so the connection address is used.
const visitorIp = (req) => (process.env.RENDER && req.headers['cf-connecting-ip']) || req.ip || 'unknown';

/**
 * 20 website leads per visitor address in 10 minutes. Not lower: many mobile users in India share one
 * address, and a real patient must never be turned away.
 */
export const websiteLeadLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => ipKeyGenerator(visitorIp(req)),
  handler: (req, res) => sendError(res, 'Too many requests. Please try again in a few minutes.', null, 429),
});

/** Hidden form field that people never see. Only bots fill it; answer "ok" so they do not adapt. */
export const HONEYPOT_FIELD = 'hp_website';
export const dropBots = (req, res, next) => {
  if (req.body?.[HONEYPOT_FIELD]) return sendSuccess(res, 'Enquiry recorded');
  next();
};

/** Rejects numbers nobody has: 9999999999, 1234567890, too short or too long. Expects a normalised phone. */
export const isPlausiblePhone = (phone) => {
  const digits = phone.replace('+', '');
  if (/^(\d)\1+$/.test(digits) || digits === '1234567890') return false;
  // A valid +91 number is already stored without +91, so one still starting with it has a wrong length.
  return phone.startsWith('+') ? /^\d{8,15}$/.test(digits) && !digits.startsWith('91') : /^[1-9]\d{9}$/.test(digits);
};
