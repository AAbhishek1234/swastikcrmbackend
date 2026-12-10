import Activity from '../models/Activity.js';
import Lead from '../models/Lead.js';
import logger from '../config/logger.js';
import { actorName } from './leadAccess.js';

const CONTACT_TYPES = new Set(['call', 'whatsapp', 'email', 'sms', 'meeting', 'site_visit']);

/** Records an activity on a lead and keeps the lead's contact counters in step. */
export const logActivity = async ({ lead, user, type, ...rest }) => {
  try {
    const leadId = lead?._id || lead;
    const activity = await Activity.create({
      lead: leadId,
      type,
      user: user?._id || null,
      userName: actorName(user),
      ...rest,
    });

    const now = activity.occurredAt || new Date();
    const update = { $set: { lastActivityAt: now } };
    if (CONTACT_TYPES.has(type)) {
      const connected = type !== 'call' || ['Connected', 'Call Back Later'].includes(rest.outcome) || rest.duration > 0;
      if (connected) update.$set.lastContactedAt = now;
    }
    if (type === 'call') update.$inc = { callCount: 1 };
    await Lead.updateOne({ _id: leadId }, update);
    return activity;
  } catch (err) {
    logger.error(`activityService: failed to log ${type} activity: ${err.message}`);
    return null;
  }
};

/** Fills {{placeholders}} in a template body with lead / user values. */
export const renderTemplate = (body, lead, user) => {
  const values = {
    name: lead?.name || '',
    first_name: (lead?.name || '').split(' ')[0],
    phone: lead?.phone || '',
    email: lead?.email || '',
    city: lead?.city || '',
    company: lead?.company || '',
    disease: lead?.diseaseName || lead?.service || '',
    hospital: lead?.hospitalName || '',
    doctor: lead?.doctorName || '',
    appointment: lead?.appointmentAt
      ? new Date(lead.appointmentAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
      : '',
    lead_id: lead?.leadCode || '',
    agent: actorName(user),
    agent_phone: user?.phone || '',
  };
  return String(body || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key) => (key in values ? values[key] : m));
};
