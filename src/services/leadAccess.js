import Lead from '../models/Lead.js';
import Settings from '../models/Settings.js';
import { NotFoundError, ForbiddenError, BadRequestError } from '../utils/errorHandler.js';
import { isManagerOrAdmin } from '../middlewares/auth.js';

// Agents only see leads assigned to them; managers and admins see every lead.
export const leadScope = (user) => (isManagerOrAdmin(user) ? {} : { assignedUser: user._id });

export const findAccessibleLead = async (user, id) => {
  const lead = await Lead.findOne({ _id: id, ...leadScope(user) });
  if (!lead) throw new NotFoundError(`Lead with ID ${id} not found`);
  return lead;
};

export const actorName = (user) => (user ? user.name || user.username : 'System');

// A lead can be closed as won or "Closed Lost" only once it has reached "Interested" (or a later open stage).
// Didn't Enquire / Invalid Number stay available from any stage.
export const CLOSE_AFTER_STAGE = 'Interested';
export const isGatedClose = (stage) => !!stage && (stage.category === 'won' || stage.name === 'Closed Lost');
// Open stages that come before "Interested" in the journey (New, DNP, Follow Up).
export const stagesBeforeInterested = (stages) => {
  const open = stages.filter((s) => s.category === 'open');
  const i = open.findIndex((s) => s.name === CLOSE_AFTER_STAGE);
  return i < 0 ? [] : open.slice(0, i).map((s) => s.name);
};

// Only admins may confirm a sale (move a lead into a "won" stage). Once a lead is won its stage
// is locked for everyone, admins included.
export const assertCanChangeStage = async (user, fromStatus, toStatus) => {
  if (fromStatus === toStatus) return;
  const settings = await Settings.get();
  const to = settings.stages.find((s) => s.name === toStatus);
  if (settings.stages.find((s) => s.name === fromStatus)?.category === 'won') {
    throw new ForbiddenError(`This lead is "${fromStatus}". A won lead's stage cannot be changed.`);
  }
  if (isGatedClose(to) && stagesBeforeInterested(settings.stages).includes(fromStatus)) {
    throw new BadRequestError(`Move the lead to "${CLOSE_AFTER_STAGE}" first. "${toStatus}" is available from "${CLOSE_AFTER_STAGE}" onwards.`);
  }
  if (isManagerOrAdmin(user)) return;
  const cat = (name) => settings.stages.find((s) => s.name === name)?.category;
  if (cat(toStatus) === 'won') throw new ForbiddenError(`Only an admin can mark a lead as "${toStatus}". Ask your admin to confirm the sale.`);
};

// Stage names in the "won" category, for bulk checks.
export const wonStageNames = async () => (await Settings.get()).stages.filter((s) => s.category === 'won').map((s) => s.name);

// Mode of payment is asked only when a lead leaves "New" for a working stage (DNP, Follow Up, Interested…),
// and is required then if the lead has none. Closing as lost (invalid number, didn't enquire…) never needs it.
// A mode sent on any other move is still accepted (e.g. a correction).
// Sets lead.paymentMode and returns a short note for the history (" · Payment: EMI"), or ''.
export const applyPaymentMode = async (lead, fromStatus, toStatus, paymentMode) => {
  const settings = await Settings.get();
  if (paymentMode) {
    const modes = settings.paymentModes || [];
    if (!modes.includes(paymentMode)) throw new BadRequestError(`Unknown mode of payment "${paymentMode}". Choose one of: ${modes.join(', ')}`);
    const note = paymentMode !== lead.paymentMode ? ` · Payment: ${paymentMode}` : '';
    lead.paymentMode = paymentMode;
    return note;
  }
  const category = settings.stages.find((s) => s.name === toStatus)?.category;
  if (fromStatus === 'New' && toStatus !== fromStatus && !lead.paymentMode && category !== 'lost') {
    const err = new BadRequestError('Choose the mode of payment (Insurance, EMI or Cash) to move this lead');
    err.details = { code: 'PAYMENT_MODE_REQUIRED' };
    throw err;
  }
  return '';
};
