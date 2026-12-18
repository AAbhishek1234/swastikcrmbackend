import mongoose from 'mongoose';

export const ACTIVITY_TYPES = [
  'call', 'whatsapp', 'email', 'sms', 'meeting', 'site_visit',
  'note', 'status_change', 'assignment', 'file', 'task', 'lead_created', 'enquiry',
];

export const CALL_OUTCOMES = [
  'Connected', 'No Answer', 'Busy', 'Switched Off', 'Not Reachable',
  'Wrong Number', 'Call Back Later', 'Failed', 'Initiated',
];

const ActivitySchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
  type: { type: String, enum: ACTIVITY_TYPES, required: true },
  direction: { type: String, enum: ['inbound', 'outbound', null], default: null },
  outcome: { type: String, default: '' },
  duration: { type: Number, default: 0 }, // seconds
  subject: { type: String, default: '' },
  message: { type: String, default: '' },
  recordingUrl: { type: String, default: '' },
  // Lead files (e.g. a call recording) uploaded together with this call or remark
  files: { type: [{ fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'LeadFile' }, name: String, mimeType: String, _id: false }], default: [] },
  provider: { type: String, default: 'manual' }, // manual | exotel | mobile_sync | whatsapp_api | smtp
  providerId: { type: String, default: '', index: true },
  phone: { type: String, default: '' },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  userName: { type: String, default: 'System' },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  occurredAt: { type: Date, default: Date.now, index: true },
  createdAt: { type: Date, default: Date.now },
});

ActivitySchema.index({ type: 1, occurredAt: -1 });

const Activity = mongoose.model('Activity', ActivitySchema);
export default Activity;
