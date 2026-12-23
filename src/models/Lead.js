import mongoose from 'mongoose';
import { notifyUser, notifyAdmins } from '../services/liveNotify.js';
import { normalisePhone } from '../utils/phone.js';
import Counter from './Counter.js';

const LeadHistorySchema = new mongoose.Schema({
  status: { type: String, required: true },
  changedBy: { type: String, default: 'System' },
  changedAt: { type: Date, default: Date.now },
  comment: { type: String },
});

const LeadNoteSchema = new mongoose.Schema({
  message: { type: String, required: true },
  author: { type: String, default: 'Agent' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: null },
});

export const PRIORITIES = ['Low', 'Medium', 'High', 'Hot'];

const LeadSchema = new mongoose.Schema({
  // Readable patient/lead ID shown to staff, e.g. SHT-2612-00042 (set automatically on create).
  leadCode: { type: String, unique: true, sparse: true },
  name: { type: String, required: [true, 'Lead name is required'], trim: true },
  phone: { type: String, required: [true, 'Lead phone number is required'], trim: true },
  alternatePhone: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, lowercase: true },
  company: { type: String, trim: true, default: '' },
  city: { type: String, trim: true },
  state: { type: String, trim: true, default: '' },
  address: { type: String, trim: true, default: '' },
  // Sources and stages are configured in Settings, so they are free strings here.
  source: { type: String, default: 'Meta Ads', trim: true },
  campaignName: { type: String, trim: true },
  adName: { type: String, trim: true },
  formName: { type: String, trim: true },
  leadStatus: { type: String, default: 'New', trim: true },
  priority: { type: String, enum: PRIORITIES, default: 'Medium' },
  tags: { type: [String], default: [] },
  dealValue: { type: Number, default: 0 },
  lostReason: { type: String, default: '' },
  wonAt: { type: Date, default: null },

  // ── Patient & eye-care details ──
  age: { type: Number, min: 0, max: 120, default: null },
  gender: { type: String, default: '' },
  service: { type: String, trim: true, default: '' }, // service picked on the website form
  diseaseCategory: { type: String, trim: true, default: '' },
  diseaseName: { type: String, trim: true, default: '' },
  appointmentType: { type: String, trim: true, default: '' },
  appointmentAt: { type: Date, default: null },
  surgeryAt: { type: Date, default: null },
  surgeryCost: { type: Number, min: 0, default: null }, // asked when the lead moves to "IPD Done"
  paymentMode: { type: String, trim: true, default: '' },
  insuranceProvider: { type: String, trim: true, default: '' },
  hospitalName: { type: String, trim: true, default: '' },
  doctorName: { type: String, trim: true, default: '' },
  referralAgent: { type: String, trim: true, default: '' },

  // Ownership: assignedUser is the real reference; assignedTo keeps the display name (legacy field).
  assignedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedTo: { type: String, default: null },
  createdByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedAt: { type: Date, default: null },
  assignedBy: { type: String, default: '' },

  nextFollowUpAt: { type: Date, default: null },
  lastContactedAt: { type: Date, default: null },
  lastActivityAt: { type: Date, default: null },
  callCount: { type: Number, default: 0 },
  enquiryCount: { type: Number, default: 1 },

  metaLeadgenId: { type: String, unique: true, sparse: true },
  customFields: { type: Map, of: String, default: {} },
  history: [LeadHistorySchema],
  notes: [LeadNoteSchema],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

LeadSchema.index({ phone: 1 });
LeadSchema.index({ leadStatus: 1, createdAt: -1 });
LeadSchema.index({ assignedUser: 1, createdAt: -1 });
LeadSchema.index({ nextFollowUpAt: 1 });
LeadSchema.index({ tags: 1 });
LeadSchema.index({ diseaseCategory: 1, createdAt: -1 });
LeadSchema.index({ appointmentAt: 1 });
LeadSchema.index({ surgeryAt: 1 });

/** Next readable lead ID: SHT-<yymm>-<5-digit running number>. */
export const nextLeadCode = async (date = new Date()) => {
  const seq = await Counter.next('leadCode');
  const yymm = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}`;
  return `SHT-${yymm}-${String(seq).padStart(5, '0')}`;
};

LeadSchema.pre('save', async function () {
  if (this.isNew && !this.leadCode) this.leadCode = await nextLeadCode(this.createdAt || new Date());
});

LeadSchema.pre('save', function () {
  this.updatedAt = new Date();
  if (this.isModified('leadStatus')) {
    const last = this.history[this.history.length - 1];
    if (!last || last.status !== this.leadStatus) {
      this.history.push({
        status: this.leadStatus,
        changedBy: 'System/Agent',
        comment: `Status set to ${this.leadStatus}`,
      });
    }
  }
});

// Every phone is stored in one format (Indian numbers as 10 digits), whatever the source.
LeadSchema.pre('validate', function () {
  if (this.isModified('phone')) this.phone = normalisePhone(this.phone) || this.phone;
  if (this.isModified('alternatePhone') && this.alternatePhone) this.alternatePhone = normalisePhone(this.alternatePhone);
});

// Remember that this save created the lead, for the admin alert below.
LeadSchema.pre('save', function () {
  if (this.isNew) this.$locals.created = true;
});

// Record when / by whom a lead got its owner. Callers may set
// lead.$locals.assignedBy (display name) and lead.$locals.actorId (who made the change).
LeadSchema.pre('save', function () {
  const changed = this.isNew ? !!this.assignedUser : this.isModified('assignedUser') && !!this.assignedUser;
  if (!changed) return;
  this.assignedAt = new Date();
  this.assignedBy = this.$locals.assignedBy || 'System';
  this.$locals.pushAssignment = true;
});

// Tell the new owner straight away (skipped when they assigned it to themselves).
LeadSchema.post('save', function (doc) {
  if (!doc.$locals.pushAssignment) return;
  doc.$locals.pushAssignment = false;
  if (doc.$locals.actorId && String(doc.$locals.actorId) === String(doc.assignedUser)) return;
  notifyUser(doc.assignedUser, 'lead_assigned', {
    _id: String(doc._id), name: doc.name, leadCode: doc.leadCode, source: doc.source,
    diseaseName: doc.diseaseName, service: doc.service, assignedBy: doc.assignedBy, assignedAt: doc.assignedAt,
  });
});

// Every new lead (Add lead form, Meta, website) alerts all admins live. Skipped for the person who
// added it and for the owner, who already gets "lead_assigned". CSV import sends one summary instead.
LeadSchema.post('save', function (doc) {
  if (!doc.$locals.created) return;
  doc.$locals.created = false;
  if (doc.$locals.quietCreate) return;
  notifyAdmins('lead_created', {
    _id: String(doc._id), name: doc.name, leadCode: doc.leadCode, source: doc.source,
    diseaseName: doc.diseaseName, service: doc.service, assignedTo: doc.assignedTo || '', createdAt: doc.createdAt,
  }, [doc.createdByUser, doc.assignedUser]);
});

const Lead = mongoose.model('Lead', LeadSchema);
export default Lead;
