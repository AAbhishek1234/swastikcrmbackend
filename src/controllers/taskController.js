import mongoose from 'mongoose';
import Task from '../models/Task.js';
import Lead from '../models/Lead.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { NotFoundError, BadRequestError } from '../utils/errorHandler.js';
import { isManagerOrAdmin } from '../middlewares/auth.js';
import { findAccessibleLead } from '../services/leadAccess.js';
import { logActivity } from '../services/activityService.js';

const sod = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const eod = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };

const taskScope = (user) => (isManagerOrAdmin(user) ? {} : { assignedUser: user._id });

const findTask = async (user, id) => {
  const task = await Task.findOne({ _id: id, ...taskScope(user) });
  if (!task) throw new NotFoundError('Task not found');
  return task;
};

/** Keeps lead.nextFollowUpAt equal to its earliest pending task. */
const syncLeadFollowUp = async (leadId) => {
  if (!leadId) return;
  const next = await Task.findOne({ lead: leadId, status: 'Pending' }).sort({ dueAt: 1 }).select('dueAt');
  await Lead.updateOne({ _id: leadId }, { nextFollowUpAt: next?.dueAt || null });
};

export const listTasks = asyncHandler(async (req, res) => {
  const filter = { ...taskScope(req.user) };
  const now = new Date();

  if (isManagerOrAdmin(req.user) && req.query.user) {
    if (req.query.user === 'me') filter.assignedUser = req.user._id;
    else if (mongoose.isValidObjectId(req.query.user)) filter.assignedUser = req.query.user;
  }
  if (req.query.lead) filter.lead = req.query.lead;
  if (req.query.type) filter.type = req.query.type;

  switch (req.query.view) {
    case 'today': filter.status = 'Pending'; filter.dueAt = { $gte: sod(), $lte: eod() }; break;
    case 'overdue': filter.status = 'Pending'; filter.dueAt = { $lt: now }; break;
    case 'upcoming': filter.status = 'Pending'; filter.dueAt = { $gt: eod() }; break;
    case 'completed': filter.status = 'Completed'; break;
    case 'pending': filter.status = 'Pending'; break;
    default: if (req.query.status) filter.status = req.query.status;
  }
  if (req.query.from || req.query.to) {
    filter.dueAt = { ...(filter.dueAt || {}) };
    if (req.query.from) filter.dueAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.dueAt.$lte = new Date(req.query.to);
  }

  const limit = Math.min(500, parseInt(req.query.limit, 10) || 200);
  const sort = req.query.view === 'completed' ? { completedAt: -1 } : { dueAt: 1 };
  const tasks = await Task.find(filter).sort(sort).limit(limit)
    .populate('lead', 'name phone leadStatus city')
    .populate('assignedUser', 'name username')
    .lean();

  const base = taskScope(req.user);
  if (filter.assignedUser) base.assignedUser = filter.assignedUser;
  const [today, overdue, upcoming] = await Promise.all([
    Task.countDocuments({ ...base, status: 'Pending', dueAt: { $gte: sod(), $lte: eod() } }),
    Task.countDocuments({ ...base, status: 'Pending', dueAt: { $lt: now } }),
    Task.countDocuments({ ...base, status: 'Pending', dueAt: { $gt: eod() } }),
  ]);

  return sendSuccess(res, 'Tasks retrieved', { tasks, counts: { today, overdue, upcoming } });
});

export const createTask = asyncHandler(async (req, res) => {
  const { title, type, description, dueAt, lead: leadId, assignedUser, priority } = req.body;
  let lead = null;
  if (leadId) lead = await findAccessibleLead(req.user, leadId);

  let owner = req.user._id;
  if (assignedUser && isManagerOrAdmin(req.user)) owner = assignedUser;
  else if (lead?.assignedUser && isManagerOrAdmin(req.user)) owner = lead.assignedUser;

  const task = await Task.create({
    title: title || (lead ? `${type || 'Follow Up'}: ${lead.name}` : 'Task'),
    type, description, dueAt, priority,
    lead: lead?._id || null,
    assignedUser: owner,
    createdBy: req.user._id,
  });
  if (lead) {
    await syncLeadFollowUp(lead._id);
    await logActivity({ lead, user: req.user, type: 'task', message: `Scheduled ${task.type} for ${new Date(dueAt).toLocaleString('en-IN')}` });
  }
  return sendSuccess(res, 'Task created', task, 201);
});

export const updateTask = asyncHandler(async (req, res) => {
  const task = await findTask(req.user, req.params.id);
  for (const f of ['title', 'type', 'description', 'dueAt', 'priority', 'status', 'outcome']) {
    if (req.body[f] !== undefined) task[f] = req.body[f];
  }
  if (req.body.assignedUser !== undefined && isManagerOrAdmin(req.user)) task.assignedUser = req.body.assignedUser || null;
  if (req.body.status === 'Completed' && !task.completedAt) task.completedAt = new Date();
  if (req.body.status === 'Pending') task.completedAt = null;
  await task.save();
  await syncLeadFollowUp(task.lead);
  return sendSuccess(res, 'Task updated', task);
});

export const completeTask = asyncHandler(async (req, res) => {
  const task = await findTask(req.user, req.params.id);
  if (task.status === 'Completed') throw new BadRequestError('Task already completed');
  task.status = 'Completed';
  task.completedAt = new Date();
  task.outcome = req.body.outcome || '';
  await task.save();

  if (task.lead) {
    await logActivity({ lead: task.lead, user: req.user, type: 'task', message: `Completed ${task.type}: ${task.title}${task.outcome ? ` — ${task.outcome}` : ''}` });
    if (req.body.nextFollowUpAt) {
      await Task.create({
        title: task.title, type: task.type, dueAt: req.body.nextFollowUpAt, lead: task.lead,
        assignedUser: task.assignedUser, createdBy: req.user._id,
      });
    }
    await syncLeadFollowUp(task.lead);
  }
  return sendSuccess(res, 'Task completed', task);
});

export const deleteTask = asyncHandler(async (req, res) => {
  const task = await findTask(req.user, req.params.id);
  await task.deleteOne();
  await syncLeadFollowUp(task.lead);
  return sendSuccess(res, 'Task deleted');
});
