import Lead from '../models/Lead.js';
import Settings from '../models/Settings.js';
import { NotFoundError, ForbiddenError } from '../utils/errorHandler.js';
import { isManagerOrAdmin } from '../middlewares/auth.js';

// Agents only see leads assigned to them; managers and admins see every lead.
export const leadScope = (user) => (isManagerOrAdmin(user) ? {} : { assignedUser: user._id });

export const findAccessibleLead = async (user, id) => {
  const lead = await Lead.findOne({ _id: id, ...leadScope(user) });
  if (!lead) throw new NotFoundError(`Lead with ID ${id} not found`);
  return lead;
};

export const actorName = (user) => (user ? user.name || user.username : 'System');

// Only managers and admins may confirm a sale: agents cannot move a lead into a
// "won" stage, nor move a lead that is already won to another stage.
export const assertCanChangeStage = async (user, fromStatus, toStatus) => {
  if (isManagerOrAdmin(user) || fromStatus === toStatus) return;
  const settings = await Settings.get();
  const cat = (name) => settings.stages.find((s) => s.name === name)?.category;
  if (cat(toStatus) === 'won') throw new ForbiddenError(`Only a manager can mark a lead as "${toStatus}". Ask your manager to confirm the sale.`);
  if (cat(fromStatus) === 'won') throw new ForbiddenError(`This lead is "${fromStatus}". Only a manager can change its stage.`);
};

// Stage names in the "won" category, for bulk checks.
export const wonStageNames = async () => (await Settings.get()).stages.filter((s) => s.category === 'won').map((s) => s.name);
