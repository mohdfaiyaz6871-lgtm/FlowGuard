import { Location } from '../models/index.js';
import { AppError } from './errors.js';

export async function resolveLocation(user) {
  let location = null;

  if (user?.locationId) {
    location = await Location.findOne({
      _id: user.locationId,
      isActive: true,
    });
  } else {
    location = await Location.findOne({ isActive: true }).sort({
      createdAt: 1,
    });
  }

  if (!location) {
    throw new AppError(
      404,
      'LOCATION_NOT_FOUND',
      'No active location configured'
    );
  }

  return location;
}

export function getLocalDateForTimezone(timezone, date = new Date()) {
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    throw new AppError(
      500,
      'INVALID_TIMEZONE',
      `Invalid location timezone: ${timezone}`
    );
  }

  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  return `${year}-${month}-${day}`;
}
