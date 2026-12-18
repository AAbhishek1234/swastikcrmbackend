import mongoose from 'mongoose';

const LeadFileSchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
  originalName: { type: String, required: true },
  // New files are stored in MongoDB (GridFS); storedName is only set on older files kept on disk
  gridFsId: { type: mongoose.Schema.Types.ObjectId, default: null },
  storedName: { type: String, default: '' },
  mimeType: { type: String, default: 'application/octet-stream' },
  size: { type: Number, default: 0 },
  category: { type: String, default: 'General' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  uploadedByName: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

const LeadFile = mongoose.model('LeadFile', LeadFileSchema);
export default LeadFile;
