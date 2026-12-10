import User from '../models/User.js';
import Lead from '../models/Lead.js';
import Task from '../models/Task.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '../utils/errorHandler.js';
import { isManagerOrAdmin } from '../middlewares/auth.js';

export const listUsers = asyncHandler(async (req, res) => {
  const filter = req.query.active === 'true' ? { isActive: true } : {};
  const users = await User.find(filter).sort({ isActive: -1, name: 1, username: 1 });

  // Sales executives only get themselves: they never pick other users and should not see the team list.
  if (!isManagerOrAdmin(req.user)) {
    const me = users.find((u) => String(u._id) === String(req.user._id));
    return sendSuccess(res, 'Users retrieved', me ? [{ _id: me._id, username: me.username, name: me.name, role: me.role, isActive: me.isActive }] : []);
  }

  const [openLeads, pendingTasks] = await Promise.all([
    Lead.aggregate([{ $match: { assignedUser: { $ne: null } } }, { $group: { _id: '$assignedUser', count: { $sum: 1 } } }]),
    Task.aggregate([{ $match: { status: 'Pending' } }, { $group: { _id: '$assignedUser', count: { $sum: 1 } } }]),
  ]);
  const leadMap = Object.fromEntries(openLeads.map((x) => [String(x._id), x.count]));
  const taskMap = Object.fromEntries(pendingTasks.map((x) => [String(x._id), x.count]));

  return sendSuccess(res, 'Users retrieved', users.map((u) => ({
    ...u.toJSON(), leadCount: leadMap[String(u._id)] || 0, pendingTasks: taskMap[String(u._id)] || 0,
  })));
});

export const createUser = asyncHandler(async (req, res) => {
  const { username, name, email, phone, password, role, dailyCallTarget } = req.body;
  if (role === 'admin' && req.user.role !== 'admin') throw new ForbiddenError('Only admins can create admins');
  const user = await User.create({ username, name, email, phone, password, role, dailyCallTarget });
  return sendSuccess(res, 'User created', user, 201);
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new NotFoundError('User not found');
  if (user.role === 'admin' && req.user.role !== 'admin') throw new ForbiddenError('Only admins can edit admins');
  if (req.body.role === 'admin' && req.user.role !== 'admin') throw new ForbiddenError('Only admins can grant admin');
  if (String(user._id) === String(req.user._id) && (req.body.isActive === false || (req.body.role && req.body.role !== user.role))) {
    throw new BadRequestError('You cannot deactivate yourself or change your own role');
  }

  for (const f of ['name', 'email', 'phone', 'role', 'isActive', 'dailyCallTarget']) {
    if (req.body[f] !== undefined) user[f] = req.body[f];
  }
  if (req.body.password) user.password = req.body.password;
  await user.save();

  if (req.body.name !== undefined) {
    await Lead.updateMany({ assignedUser: user._id }, { assignedTo: user.name || user.username });
  }
  return sendSuccess(res, 'User updated', user);
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  for (const f of ['name', 'email', 'phone']) if (req.body[f] !== undefined) user[f] = req.body[f];
  if (req.body.newPassword) {
    if (!req.body.currentPassword || !(await user.comparePassword(req.body.currentPassword))) {
      throw new BadRequestError('Current password is incorrect');
    }
    user.password = req.body.newPassword;
  }
  await user.save();
  return sendSuccess(res, 'Profile updated', user);
});
