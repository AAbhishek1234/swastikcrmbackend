import { Strategy as JwtStrategy } from 'passport-jwt';
import User from '../models/User.js';
import logger from './logger.js';

// Extract JWT from httpOnly cookie OR Authorization: Bearer header (cross-domain support)
const cookieExtractor = (req) => {
  if (req?.cookies?.token) return req.cookies.token;
  const auth = req?.headers?.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7);
  return null;
};

const configurePassport = (passport) => {
  const opts = {
    jwtFromRequest: cookieExtractor,
    secretOrKey: process.env.JWT_SECRET || 'bhakti_jwt_secret_key',
  };

  passport.use(
    new JwtStrategy(opts, async (jwt_payload, done) => {
      try {
        logger.debug(`passport: Verifying JWT payload: ${JSON.stringify(jwt_payload)}`);
        
        // Find user by ID embedded in the JWT payload
        const user = await User.findById(jwt_payload.id).select('-password');
        
        if (user && user.isActive !== false) {
          logger.debug(`passport: User authenticated: "${user.username}"`);
          return done(null, user);
        }
        
        logger.warn(`passport: Token validation failed: User with ID ${jwt_payload.id} no longer exists.`);
        return done(null, false);
      } catch (error) {
        logger.error(`passport: Strategy error: ${error.message}`);
        return done(error, false);
      }
    })
  );
};

export default configurePassport;
