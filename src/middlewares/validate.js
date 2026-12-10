import { ValidationError } from '../utils/errorHandler.js';

/**
 * Express middleware to validate request parameters, body, or query against a Zod schema.
 * @param {import('zod').ZodSchema} schema Zod Schema
 */
const validate = (schema) => (req, res, next) => {
  try {
    const parsed = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (!parsed.success) {
      // Map Zod errors to an understandable list
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError('Validation failed on request inputs', details);
    }

    // Replace inputs with validated/parsed results (handles defaults/coercions)
    if (parsed.data.body) req.body = parsed.data.body;
    if (parsed.data.query) req.query = parsed.data.query;
    if (parsed.data.params) req.params = parsed.data.params;

    next();
  } catch (error) {
    next(error);
  }
};

export default validate;
