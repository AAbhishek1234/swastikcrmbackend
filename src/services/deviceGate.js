import { ForbiddenError } from '../utils/errorHandler.js';

/**
 * Agents may use the CRM only on a laptop or desktop computer; admins may use any device.
 * The device is read from the browser's own headers (User-Agent and the Sec-CH-UA-Mobile hint).
 * Set AGENT_LAPTOP_ONLY=false to switch the rule off.
 */
export const LAPTOP_ONLY_CODE = 'LAPTOP_ONLY';

const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile|Tablet|Opera Mini|IEMobile|webOS|BlackBerry|BB10|Silk|Kindle|KFAPWI|PlayBook/i;

export const isPhoneOrTablet = (req) => {
  if (req.get('sec-ch-ua-mobile') === '?1') return true;
  return MOBILE_UA.test(req.get('user-agent') || '');
};

const ruleOn = () => String(process.env.AGENT_LAPTOP_ONLY ?? 'true').toLowerCase() !== 'false';

export const isAllowedDevice = (user, req) => !ruleOn() || !user || user.role === 'admin' || !isPhoneOrTablet(req);

export const laptopOnlyError = () => {
  const err = new ForbiddenError('Access Denied! Your device is not authorized to access the CRM system.');
  err.details = { code: LAPTOP_ONLY_CODE };
  return err;
};

/** Middleware: runs after the sign-in check on every protected route. */
export const laptopOnly = (req, res, next) => (isAllowedDevice(req.user, req) ? next() : next(laptopOnlyError()));
