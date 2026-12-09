export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function formatErrorResponse(code, message, details = undefined) {
  const payload = { error: message, code };
  if (details !== undefined) {
    payload.details = details;
  }
  return payload;
}
