export function getJwtConfig() {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is required');
  }

  return {
    secret,
    expiresIn: process.env.JWT_EXPIRES_IN?.trim() || '7d',
  };
}

export function parseAllowedOrigins(rawOrigin) {
  const origins = String(rawOrigin || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return origins.length <= 1 ? origins[0] || 'http://localhost:5173' : origins;
}
