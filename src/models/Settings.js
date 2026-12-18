import mongoose from 'mongoose';
import {
  DEFAULT_STAGES, DEFAULT_SOURCES, DEFAULT_TAGS, DEFAULT_LOST_REASONS, DEFAULT_DISEASE_CATALOG,
  DEFAULT_APPOINTMENT_TYPES, DEFAULT_PAYMENT_MODES, DEFAULT_SERVICES,
} from '../config/eyeCare.js';

// Defaults live in config/eyeCare.js; re-exported here for existing imports.
export { DEFAULT_STAGES, DEFAULT_SOURCES } from '../config/eyeCare.js';

const StageSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  color: { type: String, default: '#71717A' },
  category: { type: String, enum: ['open', 'won', 'lost'], default: 'open' },
}, { _id: false });

const CustomFieldSchema = new mongoose.Schema({
  key: { type: String, required: true, trim: true },
  label: { type: String, required: true, trim: true },
  type: { type: String, enum: ['text', 'number', 'date', 'select'], default: 'text' },
  options: { type: [String], default: [] },
}, { _id: false });

const DiseaseGroupSchema = new mongoose.Schema({
  category: { type: String, required: true, trim: true },
  diseases: { type: [String], default: [] },
}, { _id: false });

const DoctorSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  hospital: { type: String, trim: true, default: '' }, // empty = works with any partner hospital
  speciality: { type: String, trim: true, default: '' },
}, { _id: false });

const SettingsSchema = new mongoose.Schema({
  singleton: { type: String, default: 'global', unique: true },
  companyName: { type: String, default: 'Swastik Health Tech' },
  stages: { type: [StageSchema], default: DEFAULT_STAGES },
  sources: { type: [String], default: DEFAULT_SOURCES },
  tags: { type: [String], default: DEFAULT_TAGS },
  lostReasons: { type: [String], default: DEFAULT_LOST_REASONS },
  // Eye-care lists used by the lead form. Mongoose fills these defaults on older settings documents too.
  diseaseCatalog: { type: [DiseaseGroupSchema], default: DEFAULT_DISEASE_CATALOG },
  services: { type: [String], default: DEFAULT_SERVICES },
  appointmentTypes: { type: [String], default: DEFAULT_APPOINTMENT_TYPES },
  paymentModes: { type: [String], default: DEFAULT_PAYMENT_MODES },
  hospitals: { type: [String], default: [] },
  doctors: { type: [DoctorSchema], default: [] },
  customFields: { type: [CustomFieldSchema], default: [] },
  autoAssign: {
    enabled: { type: Boolean, default: false },
    userIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    lastIndex: { type: Number, default: -1 },
  },
  // Sales executives may use the CRM only from these IPs (office WiFi) while enabled. Admins are never blocked.
  officeNetwork: {
    enabled: { type: Boolean, default: false },
    ips: { type: [{ ip: { type: String, trim: true }, label: { type: String, trim: true, default: '' }, _id: false }], default: [] },
  },
  updatedAt: { type: Date, default: Date.now },
});

SettingsSchema.statics.get = async function () {
  let doc = await this.findOne({ singleton: 'global' });
  if (!doc) doc = await this.create({ singleton: 'global' });
  return doc;
};

const Settings = mongoose.model('Settings', SettingsSchema);
export default Settings;
