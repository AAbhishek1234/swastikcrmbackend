import logger from '../config/logger.js';

/**
 * Cloud telephony (click-to-call). Supports Exotel out of the box; when no provider is
 * configured the CRM falls back to the agent's phone dialer (tel: link) plus manual logging.
 *
 * Exotel env: TELEPHONY_PROVIDER=exotel, EXOTEL_SID, EXOTEL_API_KEY, EXOTEL_API_TOKEN,
 *             EXOTEL_SUBDOMAIN (api.exotel.com | api.in.exotel.com), EXOTEL_CALLER_ID,
 *             PUBLIC_API_URL (for status callbacks), TELEPHONY_WEBHOOK_TOKEN
 */
export const getTelephonyStatus = () => {
  const provider = (process.env.TELEPHONY_PROVIDER || '').toLowerCase();
  if (provider === 'exotel' && process.env.EXOTEL_SID && process.env.EXOTEL_API_KEY && process.env.EXOTEL_API_TOKEN) {
    return { provider: 'exotel', enabled: true };
  }
  return { provider: 'dialer', enabled: false };
};

const normalise = (phone) => {
  const digits = String(phone || '').replace(/[^\d+]/g, '');
  if (/^\d{10}$/.test(digits)) return `0${digits}`;
  return digits;
};

export const clickToCall = async ({ agentPhone, customerPhone, activityId }) => {
  const status = getTelephonyStatus();
  if (!status.enabled) {
    return { initiated: false, provider: 'dialer' };
  }

  const sid = process.env.EXOTEL_SID;
  const sub = process.env.EXOTEL_SUBDOMAIN || 'api.exotel.com';
  const auth = Buffer.from(`${process.env.EXOTEL_API_KEY}:${process.env.EXOTEL_API_TOKEN}`).toString('base64');

  const params = new URLSearchParams({
    From: normalise(agentPhone),
    To: normalise(customerPhone),
    CallerId: process.env.EXOTEL_CALLER_ID || '',
    Record: 'true',
  });
  if (process.env.PUBLIC_API_URL) {
    const token = encodeURIComponent(process.env.TELEPHONY_WEBHOOK_TOKEN || '');
    params.append('StatusCallback', `${process.env.PUBLIC_API_URL}/webhook/telephony/exotel?token=${token}&activity=${activityId}`);
    params.append('StatusCallbackContentType', 'application/json');
  }

  const res = await fetch(`https://${sub}/v1/Accounts/${sid}/Calls/connect.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    logger.error(`telephonyService: Exotel error ${res.status}: ${JSON.stringify(data)}`);
    throw new Error(data?.RestException?.Message || 'Cloud telephony call failed');
  }
  return { initiated: true, provider: 'exotel', callSid: data?.Call?.Sid || '' };
};
