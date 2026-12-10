/**
 * Formats all successful API responses uniformly
 * @param {object} res Express response object
 * @param {string} message Description of the operation result
 * @param {any} data Actual payload to return
 * @param {number} statusCode HTTP Status Code (default 200)
 */
export const sendSuccess = (res, message, data = null, statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
};

/**
 * Formats all error API responses uniformly
 * @param {object} res Express response object
 * @param {string} message Error message
 * @param {any} details Sub-details/validation errors array
 * @param {number} statusCode HTTP Status Code (default 500)
 */
export const sendError = (res, message, details = null, statusCode = 500) => {
  return res.status(statusCode).json({
    success: false,
    error: {
      status: statusCode,
      message,
      ...(details && { details }),
    },
  });
};
