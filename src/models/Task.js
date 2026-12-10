import mongoose from 'mongoose';

// 'Meeting' and 'Site Visit' stay for older tasks; the UI shows the eye-care types first.
export const TASK_TYPES = ['Call', 'Follow Up', 'Consultation', 'Hospital Visit', 'Surgery', 'Post-op Follow Up', 'WhatsApp', 'Email', 'Meeting', 'Site Visit', 'Other'];
export const TASK_STATUSES = ['Pending', 'Completed', 'Cancelled'];

const TaskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  type: { type: String, enum: TASK_TYPES, default: 'Follow Up' },
  description: { type: String, default: '' },
  dueAt: { type: Date, required: true, index: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null, index: true },
  assignedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: TASK_STATUSES, default: 'Pending', index: true },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Medium' },
  completedAt: { type: Date, default: null },
  outcome: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

TaskSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

const Task = mongoose.model('Task', TaskSchema);
export default Task;
