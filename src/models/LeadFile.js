import mongoose from 'mongoose';

const LeadFileSchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
  originalName: { type: String, required: true },
  storedName: { type: String, required: true },
  mimeType: { type: String, default: 'application/octet-stream' },
  size: { type: Number, default: 0 },
  category: { type: String, default: 'General' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  uploadedByName: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

const LeadFile = mongoose.model('LeadFile', LeadFileSchema);
export default LeadFile;
