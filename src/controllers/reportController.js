import mongoose from 'mongoose';
import Lead from '../models/Lead.js';
import Activity from '../models/Activity.js';
import Task from '../models/Task.js';
import User from '../models/User.js';
import Settings from '../models/Settings.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { isManagerOrAdmin } from '../middlewares/auth.js';
import { addClient } from '../services/liveNotify.js';

const TZ = process.env.CRM_TIMEZONE || 'Asia/Kolkata';

const range = (q) => {
  const to = q.to ? new Date(q.to) : new Date();
  to.setHours(23, 59, 59, 999);
  const from = q.from ? new Date(q.from) : new Date(to.getTime() - 29 * 86400000);
  from.setHours(0, 0, 0, 0);
  return { from, to };
};

const todayRange = () => {
  const s = new Date(); s.setHours(0, 0, 0, 0);
  const e = new Date(); e.setHours(23, 59, 59, 999);
  return { s, e };
};

export const getOverview = asyncHandler(async (req, res) => {
  const { from, to } = range(req.query);
  const { s, e } = todayRange();
  const manager = isManagerOrAdmin(req.user);

  // Scope: agents see their own numbers; managers can drill into one user.
  let userId = null;
  if (!manager) userId = req.user._id;
  else if (req.query.user && mongoose.isValidObjectId(req.query.user)) userId = new mongoose.Types.ObjectId(req.query.user);

  const leadScope = userId ? { assignedUser: userId } : {};
  const actScope = userId ? { user: userId } : {};
  const taskScope = userId ? { assignedUser: userId } : {};
  const inRange = { ...leadScope, createdAt: { $gte: from, $lte: to } };

  const settings = await Settings.get();
  const wonStages = settings.stages.filter((x) => x.category === 'won').map((x) => x.name);
  const lostStages = settings.stages.filter((x) => x.category === 'lost').map((x) => x.name);
  const openStages = settings.stages.filter((x) => x.category === 'open').map((x) => x.name);

  const [
    totalLeads, newToday, wonInRange, lostInRange, untouched, pipelineValue, wonValue,
    byStage, bySource, trend, wonTrend, callStatsToday, callStatsRange, callOutcomes,
    tasksToday, tasksOverdue, lostReasons, allTimeLeads, followUpsMissed, tasksPending,
  ] = await Promise.all([
    Lead.countDocuments(inRange),
    Lead.countDocuments({ ...leadScope, createdAt: { $gte: s, $lte: e } }),
    Lead.countDocuments({ ...leadScope, leadStatus: { $in: wonStages }, wonAt: { $gte: from, $lte: to } }),
    Lead.countDocuments({ ...inRange, leadStatus: { $in: lostStages } }),
    Lead.countDocuments({ ...leadScope, leadStatus: { $in: openStages }, lastContactedAt: null }),
    Lead.aggregate([{ $match: { ...leadScope, leadStatus: { $in: openStages } } }, { $group: { _id: null, v: { $sum: '$dealValue' } } }]),
    Lead.aggregate([{ $match: { ...leadScope, leadStatus: { $in: wonStages }, wonAt: { $gte: from, $lte: to } } }, { $group: { _id: null, v: { $sum: '$dealValue' } } }]),
    Lead.aggregate([{ $match: leadScope }, { $group: { _id: '$leadStatus', count: { $sum: 1 }, value: { $sum: '$dealValue' } } }]),
    Lead.aggregate([
      { $match: inRange },
      { $group: { _id: '$source', count: { $sum: 1 }, won: { $sum: { $cond: [{ $in: ['$leadStatus', wonStages] }, 1, 0] } } } },
      { $sort: { count: -1 } },
    ]),
    Lead.aggregate([
      { $match: inRange },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Lead.aggregate([
      { $match: { ...leadScope, wonAt: { $gte: from, $lte: to } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$wonAt', timezone: TZ } }, count: { $sum: 1 } } },
    ]),
    Activity.aggregate([
      { $match: { ...actScope, type: 'call', occurredAt: { $gte: s, $lte: e } } },
      { $group: { _id: null, total: { $sum: 1 }, connected: { $sum: { $cond: [{ $or: [{ $eq: ['$outcome', 'Connected'] }, { $gt: ['$duration', 0] }] }, 1, 0] } }, duration: { $sum: '$duration' } } },
    ]),
    Activity.aggregate([
      { $match: { ...actScope, type: 'call', occurredAt: { $gte: from, $lte: to } } },
      { $group: { _id: null, total: { $sum: 1 }, connected: { $sum: { $cond: [{ $or: [{ $eq: ['$outcome', 'Connected'] }, { $gt: ['$duration', 0] }] }, 1, 0] } }, duration: { $sum: '$duration' } } },
    ]),
    Activity.aggregate([
      { $match: { ...actScope, type: 'call', occurredAt: { $gte: from, $lte: to } } },
      { $group: { _id: '$outcome', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Task.countDocuments({ ...taskScope, status: 'Pending', dueAt: { $gte: s, $lte: e } }),
    Task.countDocuments({ ...taskScope, status: 'Pending', dueAt: { $lt: new Date() } }),
    Lead.aggregate([
      { $match: { ...inRange, leadStatus: { $in: lostStages }, lostReason: { $nin: ['', null] } } },
      { $group: { _id: '$lostReason', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Lead.countDocuments(leadScope),
    Lead.countDocuments({ ...leadScope, leadStatus: { $in: openStages }, nextFollowUpAt: { $lt: new Date() } }),
    Task.countDocuments({ ...taskScope, status: 'Pending' }),
  ]);

  // Fill every day of the range so the trend chart has no gaps.
  const trendMap = Object.fromEntries(trend.map((t) => [t._id, t.count]));
  const wonMap = Object.fromEntries(wonTrend.map((t) => [t._id, t.count]));
  const days = [];
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 86400000)) {
    const key = fmt.format(d);
    if (!days.find((x) => x.date === key)) days.push({ date: key, leads: trendMap[key] || 0, won: wonMap[key] || 0 });
  }

  const stageMap = Object.fromEntries(byStage.map((x) => [x._id, x]));
  const stages = settings.stages.map((st) => ({
    name: st.name, color: st.color, category: st.category,
    // Money figures are for managers and admins only; sales executives get 0
    count: stageMap[st.name]?.count || 0, value: manager ? stageMap[st.name]?.value || 0 : 0,
  }));

  const cToday = callStatsToday[0] || { total: 0, connected: 0, duration: 0 };
  const cRange = callStatsRange[0] || { total: 0, connected: 0, duration: 0 };

  return sendSuccess(res, 'Overview retrieved', {
    range: { from, to },
    kpis: {
      totalLeads, allTimeLeads, newToday, won: wonInRange, lost: lostInRange, untouched, followUpsMissed,
      conversionRate: totalLeads ? Math.round((wonInRange / totalLeads) * 1000) / 10 : 0,
      pipelineValue: manager ? pipelineValue[0]?.v || 0 : 0, wonValue: manager ? wonValue[0]?.v || 0 : 0,
      callsToday: cToday.total, connectedToday: cToday.connected, talkTimeToday: cToday.duration,
      callsInRange: cRange.total, connectedInRange: cRange.connected, talkTimeInRange: cRange.duration,
      tasksToday, tasksOverdue, tasksPending,
      dailyCallTarget: userId ? (await User.findById(userId).select('dailyCallTarget'))?.dailyCallTarget || 0 : 0,
    },
    stages,
    sources: bySource.map((x) => ({ source: x._id || 'Unknown', count: x.count, won: x.won })),
    trend: days,
    callOutcomes: callOutcomes.map((x) => ({ outcome: x._id || 'Unknown', count: x.count })),
    lostReasons: lostReasons.map((x) => ({ reason: x._id, count: x.count })),
  });
});

/** Team leaderboard: per-user leads, calls, conversions and workload. */
export const getTeamPerformance = asyncHandler(async (req, res) => {
  const { from, to } = range(req.query);
  const { s, e } = todayRange();
  const settings = await Settings.get();
  const wonStages = settings.stages.filter((x) => x.category === 'won').map((x) => x.name);
  const openStages = settings.stages.filter((x) => x.category === 'open').map((x) => x.name);

  const users = await User.find({ isActive: true }).select('name username role dailyCallTarget');
  const [assigned, open, won, calls, callsToday, overdue, dnp, followUp] = await Promise.all([
    Lead.aggregate([{ $match: { createdAt: { $gte: from, $lte: to } } }, { $group: { _id: '$assignedUser', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { leadStatus: { $in: openStages } } }, { $group: { _id: '$assignedUser', n: { $sum: 1 } } }]),
    Lead.aggregate([
      { $match: { leadStatus: { $in: wonStages }, wonAt: { $gte: from, $lte: to } } },
      { $group: { _id: '$assignedUser', n: { $sum: 1 }, v: { $sum: '$dealValue' } } },
    ]),
    Activity.aggregate([
      { $match: { type: 'call', occurredAt: { $gte: from, $lte: to } } },
      { $group: { _id: '$user', n: { $sum: 1 }, connected: { $sum: { $cond: [{ $or: [{ $eq: ['$outcome', 'Connected'] }, { $gt: ['$duration', 0] }] }, 1, 0] } }, duration: { $sum: '$duration' } } },
    ]),
    Activity.aggregate([{ $match: { type: 'call', occurredAt: { $gte: s, $lte: e } } }, { $group: { _id: '$user', n: { $sum: 1 } } }]),
    Task.aggregate([{ $match: { status: 'Pending', dueAt: { $lt: new Date() } } }, { $group: { _id: '$assignedUser', n: { $sum: 1 } } }]),
    // Leads sitting in these stages right now (not limited to the chosen date range)
    Lead.aggregate([{ $match: { leadStatus: 'DNP' } }, { $group: { _id: '$assignedUser', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { leadStatus: 'Follow Up' } }, { $group: { _id: '$assignedUser', n: { $sum: 1 } } }]),
  ]);

  const m = (arr) => Object.fromEntries(arr.map((x) => [String(x._id), x]));
  const [A, O, W, C, CT, OD, DNP, FU] = [m(assigned), m(open), m(won), m(calls), m(callsToday), m(overdue), m(dnp), m(followUp)];

  const rows = users.map((u) => {
    const id = String(u._id);
    const leads = A[id]?.n || 0;
    const wonN = W[id]?.n || 0;
    return {
      userId: id, name: u.name || u.username, role: u.role, dailyCallTarget: u.dailyCallTarget || 0,
      leadsAssigned: leads, openLeads: O[id]?.n || 0, won: wonN, wonValue: W[id]?.v || 0,
      conversionRate: leads ? Math.round((wonN / leads) * 1000) / 10 : 0,
      calls: C[id]?.n || 0, connectedCalls: C[id]?.connected || 0, talkTime: C[id]?.duration || 0,
      callsToday: CT[id]?.n || 0, overdueTasks: OD[id]?.n || 0,
      dnpLeads: DNP[id]?.n || 0, followUpLeads: FU[id]?.n || 0,
    };
  }).sort((a, b) => b.won - a.won || b.calls - a.calls);

  return sendSuccess(res, 'Team performance retrieved', {
    rows,
    unassigned: { leads: A.null?.n || 0, open: O.null?.n || 0 },
  });
});

/** Header bell: what needs attention right now for the signed-in user. */
export const getNotifications = asyncHandler(async (req, res) => {
  const now = new Date();
  const soon = new Date(now.getTime() + 60 * 60 * 1000);
  const { e } = todayRange();
  const since = req.query.since ? new Date(req.query.since) : new Date(now.getTime() - 24 * 3600000);

  const [overdue, overdueCount, dueSoon, dueToday, newLeads, enquiryRows] = await Promise.all([
    Task.find({ assignedUser: req.user._id, status: 'Pending', dueAt: { $lt: now } }).sort({ dueAt: 1 }).limit(10).populate('lead', 'name phone').lean(),
    Task.countDocuments({ assignedUser: req.user._id, status: 'Pending', dueAt: { $lt: now } }),
    Task.find({ assignedUser: req.user._id, status: 'Pending', dueAt: { $gte: now, $lte: soon } }).sort({ dueAt: 1 }).limit(10).populate('lead', 'name phone').lean(),
    Task.countDocuments({ assignedUser: req.user._id, status: 'Pending', dueAt: { $gte: now, $lte: e } }),
    // Agents: leads given to them in the last day (by someone else or auto-assign).
    // Admins: also every new lead that came in (Meta, website, import, another user), whoever owns it.
    Lead.find(isManagerOrAdmin(req.user) ? {
      createdByUser: { $ne: req.user._id },
      $or: [{ createdAt: { $gte: since } }, { assignedUser: req.user._id, assignedAt: { $gte: since } }],
    } : {
      assignedUser: req.user._id,
      createdByUser: { $ne: req.user._id },
      $or: [{ assignedAt: { $gte: since } }, { assignedAt: null, createdAt: { $gte: since } }],
    }).sort({ createdAt: -1 }).limit(20).select('name phone source createdAt assignedAt assignedBy assignedUser assignedTo leadCode diseaseName').lean(),
    // Repeat enquiries from known patients: admins see all, agents only on their own leads.
    Activity.find({ type: 'enquiry', createdAt: { $gte: since }, user: { $ne: req.user._id } })
      .sort({ createdAt: -1 }).limit(60).select('lead message createdAt')
      .populate('lead', 'name leadCode assignedUser assignedTo enquiryCount').lean(),
  ]);
  const admin = isManagerOrAdmin(req.user);
  const seenLead = new Set(); // one row per lead: its latest enquiry, with the lead's running ×N count
  const enquiries = enquiryRows
    .filter((a) => a.lead && (admin || String(a.lead.assignedUser || '') === String(req.user._id)))
    .filter((a) => !seenLead.has(String(a.lead._id)) && seenLead.add(String(a.lead._id)))
    .slice(0, 20);

  return sendSuccess(res, 'Notifications retrieved', {
    overdue, dueSoon, newLeads, enquiries,
    counts: { overdue: overdueCount, dueSoon: dueSoon.length, dueToday, newLeads: newLeads.length, enquiries: enquiries.length },
  });
});

/** GET /api/reports/notifications/stream — live events (Server-Sent Events) for the signed-in user. */
export const streamNotifications = (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // stop Nginx from buffering the stream
  });
  res.flushHeaders();
  res.write('event: ready\ndata: {}\n\n');
  const remove = addClient(req.user._id, res, req.user.role);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000); // keeps proxies from closing an idle stream
  req.on('close', () => { clearInterval(ping); remove(); });
};
