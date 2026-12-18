import { isManagerOrAdmin } from './auth.js';

// Money / payment details that sales agents must never receive.
// Payment mode is not hidden: agents pick it when a lead first leaves "New".
export const AGENT_HIDDEN_FIELDS = ['dealValue', 'insuranceProvider'];

const strip = (value, seen = new WeakSet()) => {
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Date || Buffer.isBuffer(value)) return value;
  if (typeof value.toJSON === 'function' && !Array.isArray(value)) value = value.toJSON();
  if (value instanceof Map) value = Object.fromEntries(value);
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => strip(v, seen));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (AGENT_HIDDEN_FIELDS.includes(k)) continue;
    out[k] = strip(v, seen);
  }
  return out;
};

// Removes hidden fields from every JSON response sent to an agent.
export const agentRedact = (req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => (req.user && !isManagerOrAdmin(req.user) ? json(strip(body)) : json(body));
  next();
};

// Drops hidden fields from an agent's request body so they cannot set or wipe them.
export const dropAgentHidden = (user, body) => {
  if (isManagerOrAdmin(user) || !body) return body;
  for (const f of AGENT_HIDDEN_FIELDS) delete body[f];
  return body;
};
