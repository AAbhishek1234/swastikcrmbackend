import Settings from '../models/Settings.js';
import Lead from '../models/Lead.js';
import Template from '../models/Template.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { BadRequestError, NotFoundError } from '../utils/errorHandler.js';
import { getTelephonyStatus } from '../services/telephonyService.js';
import { emailEnabled, whatsappApiEnabled } from '../services/messagingService.js';
import { CALL_OUTCOMES } from '../models/Activity.js';
import { TASK_TYPES } from '../models/Task.js';
import { PRIORITIES } from '../models/Lead.js';

export const getSettings = asyncHandler(async (req, res) => {
  const settings = await Settings.get();
  return sendSuccess(res, 'Settings retrieved', {
    ...settings.toObject(),
    meta: {
      callOutcomes: CALL_OUTCOMES,
      taskTypes: TASK_TYPES,
      priorities: PRIORITIES,
      integrations: {
        telephony: getTelephonyStatus(),
        email: emailEnabled(),
        whatsappApi: whatsappApiEnabled(),
        metaAds: Boolean(process.env.META_ACCESS_TOKEN && !process.env.META_ACCESS_TOKEN.startsWith('your_')),
      },
    },
  });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await Settings.get();
  const {
    stages, sources, tags, lostReasons, customFields, autoAssign, companyName,
    diseaseCatalog, services, appointmentTypes, paymentModes, hospitals, doctors,
  } = req.body;

  if (stages) {
    if (!stages.length) throw new BadRequestError('At least one stage is required');
    const names = stages.map((s) => s.name.trim());
    if (new Set(names).size !== names.length) throw new BadRequestError('Stage names must be unique');
    // Renames: { from, to } pairs move existing leads to the new stage name.
    for (const r of req.body.renames || []) {
      if (r.from && r.to && r.from !== r.to) await Lead.updateMany({ leadStatus: r.from }, { leadStatus: r.to });
    }
    const removed = settings.stages.map((s) => s.name).filter((n) => !names.includes(n));
    const inUse = removed.length ? await Lead.countDocuments({ leadStatus: { $in: removed } }) : 0;
    if (inUse) throw new BadRequestError(`Cannot remove stage(s) ${removed.join(', ')}: ${inUse} lead(s) still use them`);
    settings.stages = stages;
  }
  if (sources) settings.sources = [...new Set(sources.map((s) => s.trim()).filter(Boolean))];
  if (tags) settings.tags = [...new Set(tags.map((s) => s.trim()).filter(Boolean))];
  if (lostReasons) settings.lostReasons = lostReasons.filter(Boolean);
  if (customFields) settings.customFields = customFields;
  if (companyName !== undefined) settings.companyName = companyName;
  const cleanList = (list) => [...new Set(list.map((s) => String(s).trim()).filter(Boolean))];
  if (diseaseCatalog) {
    settings.diseaseCatalog = diseaseCatalog
      .map((g) => ({ category: g.category.trim(), diseases: cleanList(g.diseases || []) }))
      .filter((g) => g.category);
  }
  if (services) settings.services = cleanList(services);
  if (appointmentTypes) settings.appointmentTypes = cleanList(appointmentTypes);
  if (paymentModes) settings.paymentModes = cleanList(paymentModes);
  if (hospitals) settings.hospitals = cleanList(hospitals);
  if (doctors) settings.doctors = doctors.filter((d) => d.name.trim());
  if (autoAssign) {
    settings.autoAssign.enabled = Boolean(autoAssign.enabled);
    if (autoAssign.userIds) settings.autoAssign.userIds = autoAssign.userIds;
  }
  settings.updatedAt = new Date();
  await settings.save();
  return sendSuccess(res, 'Settings saved', settings);
});

// ── Message templates ──
export const listTemplates = asyncHandler(async (req, res) => {
  const filter = req.query.channel ? { channel: req.query.channel } : {};
  const templates = await Template.find(filter).sort({ channel: 1, name: 1 });
  return sendSuccess(res, 'Templates retrieved', templates);
});

export const createTemplate = asyncHandler(async (req, res) => {
  const t = await Template.create({ ...req.body, createdBy: req.user._id });
  return sendSuccess(res, 'Template created', t, 201);
});

export const updateTemplate = asyncHandler(async (req, res) => {
  const t = await Template.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after', runValidators: true });
  if (!t) throw new NotFoundError('Template not found');
  return sendSuccess(res, 'Template updated', t);
});

export const deleteTemplate = asyncHandler(async (req, res) => {
  await Template.deleteOne({ _id: req.params.id });
  return sendSuccess(res, 'Template deleted');
});
