import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import logger from '../config/logger.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { BadRequestError, ValidationError, UnauthorizedError } from '../utils/errorHandler.js';
import { isAllowedNetwork, officeNetworkError, clientIp } from '../services/officeNetwork.js';
import { isAllowedDevice, laptopOnlyError } from '../services/deviceGate.js';

// Helper to sign JWT token
const signToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET || 'bhakti_jwt_secret_key', {
    expiresIn: '1d',
  });
};

// 1. User login and HTTP-only cookie set
export const login = async (req, res, next) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      throw new BadRequestError('Username and password are required');
    }

    // Search for user by lowercase username
    const user = await User.findOne({ username: username.toLowerCase() });
    
    if (!user) {
      logger.warn(`authController: Failed login attempt for non-existing user "${username}"`);
      throw new UnauthorizedError('Invalid credentials');
    }

    // Verify hashed password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      logger.warn(`authController: Failed password attempt for user "${username}"`);
      throw new UnauthorizedError('Invalid credentials');
    }

    if (user.isActive === false) {
      throw new UnauthorizedError('Your account has been deactivated. Contact your administrator.');
    }
    if (!(await isAllowedNetwork(user, req))) {
      logger.warn(`authController: "${username}" tried to sign in from outside the office network (${clientIp(req)})`);
      throw officeNetworkError();
    }
    if (!isAllowedDevice(user, req)) {
      logger.warn(`authController: agent "${username}" tried to sign in from a phone or tablet`);
      throw laptopOnlyError();
    }
    user.lastLoginAt = new Date();
    await user.save();

    // Generate JWT token
    const token = signToken(user._id);

    // Set secure HTTP-only cookie
    const cookieOptions = {
      httpOnly: true,
      expires: new Date(Date.now() + 24 * 60 * 60 * 1000), // 1 Day
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
    };

    res.cookie('token', token, cookieOptions);

    logger.info(`✅ User logged in successfully: "${user.username}" (Role: ${user.role})`);

    const userResponse = user.toJSON();

    // Return success response with token explicitly so the frontend can also save it if needed
    return sendSuccess(res, 'Login successful', { user: userResponse, token }, 200);
  } catch (error) {
    next(error);
  }
};

// 2. User logout and cookie clear
export const logout = (req, res, next) => {
  try {
    res.cookie('token', 'loggedout', {
      httpOnly: true,
      expires: new Date(Date.now() + 1000), // expire in 1s
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
    });

    logger.info('User logged out successfully.');
    return sendSuccess(res, 'Logout successful');
  } catch (error) {
    next(error);
  }
};

// 3. Retrieve currently authenticated user profile
export const getMe = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Not authenticated');
    }
    
    return sendSuccess(res, 'Active user session retrieved successfully', { user: req.user });
  } catch (error) {
    next(error);
  }
};
