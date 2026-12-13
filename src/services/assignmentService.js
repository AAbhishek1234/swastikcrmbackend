import Settings from '../models/Settings.js';
import User from '../models/User.js';
import logger from '../config/logger.js';

/**
 * Picks the next owner using round-robin over the users enabled in Settings.autoAssign.
 * Returns null when auto-assignment is off or nobody is eligible.
 */
export const pickNextAssignee = async () => {
  try {
    const settings = await Settings.get();
    if (!settings.autoAssign?.enabled || !settings.autoAssign.userIds?.length) return null;

    const users = await User.find({ _id: { $in: settings.autoAssign.userIds }, isActive: true }).sort({ _id: 1 });
    if (!users.length) return null;

    // Atomic increment so concurrent webhooks don't hand out the same slot.
    const updated = await Settings.findOneAndUpdate(
      { singleton: 'global' },
      { $inc: { 'autoAssign.lastIndex': 1 } },
      { returnDocument: 'after' }
    );
    const idx = Math.abs(updated.autoAssign.lastIndex) % users.length;
    return users[idx];
  } catch (err) {
    logger.error(`assignmentService: ${err.message}`);
    return null;
  }
};

/** Applies auto-assignment to a lead document (not saved). */
export const applyAutoAssign = async (leadDoc) => {
  if (leadDoc.assignedUser) return null;
  const user = await pickNextAssignee();
  if (!user) return null;
  leadDoc.assignedUser = user._id;
  leadDoc.assignedTo = user.name || user.username;
  leadDoc.$locals.assignedBy = 'Auto-assign';
  leadDoc.history.push({
    status: leadDoc.leadStatus || 'New',
    changedBy: 'System (Auto-assign)',
    comment: `Lead auto-assigned to ${leadDoc.assignedTo}`,
  });
  return user;
};
