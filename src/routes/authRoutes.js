import express from 'express';
import passport from 'passport';
import { z } from 'zod';
import validate from '../middlewares/validate.js';
import { login, logout, getMe } from '../controllers/authController.js';

const router = express.Router();

const loginSchema = z.object({
  body: z.object({
    username: z.string().min(1, 'Username is required'),
    password: z.string().min(1, 'Password is required'),
  }),
});

// Auth operations
router.post('/login', validate(loginSchema), login);
router.post('/logout', logout);

// Profile session retrieval (Protected by Passport JWT)
router.get('/me', passport.authenticate('jwt', { session: false }), getMe);

export default router;
