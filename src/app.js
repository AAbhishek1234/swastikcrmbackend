import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import logger from './config/logger.js';
import { globalErrorHandler, NotFoundError } from './utils/errorHandler.js';
import configurePassport from './config/passport.js';
import leadRoutes from './routes/leadRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import authRoutes from './routes/authRoutes.js';
import { agentRedact } from './middlewares/agentRedact.js';
import { activityRouter, taskRouter, userRouter, settingsRouter, reportRouter } from './routes/crmRoutes.js';

const app = express();

// Initialize passport JWT configuration
configurePassport(passport);
app.use(passport.initialize());

// 1. Configure CORS to allow secure cookies across domains
const allowedOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map(o => o.trim())
  : true;

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Hub-Signature-256', 'X-Api-Key'],
  exposedHeaders: ['Content-Disposition'],
}));

// Parse Cookie headers and populate req.cookies
app.use(cookieParser());

// 2. Custom Logger HTTP request middleware
app.use((req, res, next) => {
  logger.http(`${req.method} ${req.originalUrl}`);
  next();
});

// 3. Body parsers with raw body capturing for webhook signature validation
// The public website form only sends a few short fields, so it gets a much smaller limit.
app.use('/webhook/website', express.json({ limit: '20kb' }));
app.use(express.json({
  limit: '10mb',
  verify: (req, res, buf) => {
    // Captures the unparsed raw request body buffer for HMAC validation
    req.rawBody = buf;
  }
}));

app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 4. API Routes
app.use(agentRedact);
app.use('/api/auth', authRoutes);
app.use('/webhook', webhookRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/activities', activityRouter);
app.use('/api/tasks', taskRouter);
app.use('/api/users', userRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/reports', reportRouter);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Swastik Health Tech CRM API is healthy and operational',
    timestamp: new Date()
  });
});

// 5. Catch-all for non-existing routes
app.use('*', (req, res, next) => {
  next(new NotFoundError(`Route ${req.originalUrl} not found`));
});

// 6. Mount Global Centralized Error Handler
app.use(globalErrorHandler);

export default app;
