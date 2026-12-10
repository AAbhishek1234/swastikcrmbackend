import logger from '../config/logger.js';

/**
 * In-memory live notifications over Server-Sent Events.
 * Each signed-in browser tab keeps one open stream; we push events to a user's streams.
 * Note: works for a single server process. With several instances, put Redis pub/sub here.
 */
const clients = new Map(); // userId -> Set<res>

export const addClient = (userId, res) => {
  const key = String(userId);
  if (!clients.has(key)) clients.set(key, new Set());
  clients.get(key).add(res);
  return () => {
    const set = clients.get(key);
    if (!set) return;
    set.delete(res);
    if (!set.size) clients.delete(key);
  };
};

export const notifyUser = (userId, event, data) => {
  if (!userId) return;
  const set = clients.get(String(userId));
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) {
    try { res.write(payload); } catch (err) { logger.warn(`liveNotify: write failed: ${err.message}`); }
  }
};
