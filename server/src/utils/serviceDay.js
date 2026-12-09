import { ServiceDay } from '../models/index.js';
import { AppError } from './errors.js';
import { getLocalDateForTimezone, resolveLocation } from './location.js';

export async function getCurrentServiceDayState(user, date = new Date()) {
  const location = await resolveLocation(user);
  const localDate = getLocalDateForTimezone(location.timezone, date);
  const serviceDay = await ServiceDay.findOne({
    locationId: location._id,
    localDate,
  });

  return {
    location,
    localDate,
    serviceDay,
    isOpen: serviceDay?.status === 'open',
  };
}

export async function requireOpenServiceDay(userOrLocation, date = new Date()) {
  const location =
    userOrLocation?.timezone !== undefined
      ? userOrLocation
      : await resolveLocation(userOrLocation);
  const localDate = getLocalDateForTimezone(location.timezone, date);

  const serviceDay = await ServiceDay.findOne({
    locationId: location._id,
    localDate,
    status: 'open',
  });

  if (!serviceDay) {
    throw new AppError(
      409,
      'SERVICE_DAY_CLOSED',
      `An open service day for ${localDate} is required`
    );
  }

  return { location, localDate, serviceDay };
}
