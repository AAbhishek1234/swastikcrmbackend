import passport from 'passport';
import { ForbiddenError } from '../utils/errorHandler.js';
import { officeNetworkOnly } from '../services/officeNetwork.js';

// Signed-in user, and (for sales executives) on the office network when that lock is on.
export const protect = [passport.authenticate('jwt', { session: false }), officeNetworkOnly];

// Allow only the listed roles through.
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new ForbiddenError('You do not have permission to perform this action'));
  }
  next();
};

export const isManagerOrAdmin = (user) => user && user.role === 'admin';

