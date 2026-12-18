import Settings from '../models/Settings.js';
import { ForbiddenError } from '../utils/errorHandler.js';

/**
 * Office-network lock: when switched on in Settings, sales executives (agents) can sign in and use
 * the CRM only from the listed IP addresses (the office WiFi's public IP). Admins are never blocked,
 * so they can always fix the list from anywhere.
 */

export const OFFICE_NETWORK_CODE = 'OFFICE_NETWORK_ONLY';

const normalise = (ip) => String(ip || '').trim().replace(/^::ffff:/i, '').toLowerCase();

/** The visitor's public IP. On Render the real client IP comes in Cloudflare's header. */
export const clientIp = (req) => normalise((process.env.RENDER && req.headers['cf-connecting-ip']) || req.ip);

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const ipv4ToInt = (ip) => ip.split('.').reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;

/** Accepts a single IPv4 / IPv6 address, or an IPv4 range like 203.0.113.0/24. */
export const isValidIpRule = (rule) => {
  const r = normalise(rule);
  if (r.includes('/')) {
    const [base, bits] = r.split('/');
    return IPV4.test(base) && /^\d{1,2}$/.test(bits) && Number(bits) <= 32;
  }
  return IPV4.test(r) || (/^[0-9a-f:]+$/.test(r) && r.includes(':'));
};

export const ipMatches = (ip, rule) => {
  const r = normalise(rule);
  if (!r.includes('/')) return ip === r;
  const [base, bits] = r.split('/');
  if (!IPV4.test(ip)) return false;
  const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
};

// Settings are read on every request, so keep them for a short while.
let cached = null;
let cachedAt = 0;
export const clearOfficeNetworkCache = () => { cached = null; };
const getRule = async () => {
  if (cached && Date.now() - cachedAt < 30_000) return cached;
  const s = await Settings.get();
  cached = { enabled: Boolean(s.officeNetwork?.enabled), ips: (s.officeNetwork?.ips || []).map((x) => x.ip) };
  cachedAt = Date.now();
  return cached;
};

export const isAllowedNetwork = async (user, req) => {
  if (!user || user.role === 'admin') return true;
  const rule = await getRule();
  if (!rule.enabled) return true;
  const ip = clientIp(req);
  return rule.ips.some((r) => ipMatches(ip, r));
};

export const officeNetworkError = () => {
  const err = new ForbiddenError('The CRM can only be used from the office network. Connect to the office WiFi and try again.');
  err.details = { code: OFFICE_NETWORK_CODE };
  return err;
};

/** Middleware: runs after the JWT check on every protected route. */
export const officeNetworkOnly = async (req, res, next) => {
  try {
    if (await isAllowedNetwork(req.user, req)) return next();
    next(officeNetworkError());
  } catch (err) {
    next(err);
  }
};
