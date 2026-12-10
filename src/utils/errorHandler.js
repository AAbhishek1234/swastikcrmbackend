import logger from '../config/logger.js';
import { sendError } from './responseFormatter.js';

export class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request') {
    super(message, 400);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details = null) {
    super(message, 400);
    this.details = details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized access') {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden access') {
    super(message, 403);
  }
}

// Global Centralized Express Error Handling Middleware
export const globalErrorHandler = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.message = err.message || 'Internal Server Error';

  // Log the error using our Winston logger
  if (err.statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} - 500 Error: ${err.message}\nStack: ${err.stack}`);
  } else {
    logger.warn(`${req.method} ${req.originalUrl} - ${err.statusCode} Warning: ${err.message}`);
  }

  // Handle specific MongoDB errors
  if (err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message;
    return sendError(res, msg, null, 400);
  }
  if (err.name === 'CastError') {
    return sendError(res, `Invalid path format: ${err.path}`, null, 400);
  }
  if (err.code === 11000) {
    const value = Object.keys(err.keyValue)[0];
    return sendError(res, `Duplicate field value entered: ${value}`, null, 400);
  }
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((el) => el.message);
    return sendError(res, 'Database validation error', messages, 400);
  }

  // Handle operational errors we trust vs unknown programming bugs
  if (err.isOperational) {
    return sendError(res, err.message, err.details || null, err.statusCode);
  }

  // If in dev, return raw stack trace for developer help, otherwise general message
  const isDev = process.env.NODE_ENV === 'development';
  return sendError(
    res,
    isDev ? err.message : 'Something went wrong on the server',
    isDev ? { stack: err.stack } : null,
    err.statusCode
  );
};
