import mongoose from 'mongoose';

const TemplateSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  channel: { type: String, enum: ['whatsapp', 'email', 'sms'], required: true },
  subject: { type: String, default: '' },
  body: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdAt: { type: Date, default: Date.now },
});

const Template = mongoose.model('Template', TemplateSchema);
export default Template;
