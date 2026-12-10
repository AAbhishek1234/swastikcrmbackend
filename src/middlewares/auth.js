import passport from 'passport';
import { ForbiddenError } from '../utils/errorHandler.js';

export const protect = passport.authenticate('jwt', { session: false });

// Allow only the listed roles through.
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new ForbiddenError('You do not have permission to perform this action'));
  }
  next();
};

export const isManagerOrAdmin = (user) => user && ['admin', 'manager'].includes(user.role);
