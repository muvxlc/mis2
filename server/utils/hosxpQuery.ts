import { createError } from 'h3';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
const MAX_RANGE_DAYS = 90;

function parseStrictDate(value: string): number | null {
  if (!DATE_RE.test(value)) return null;
  const parts = value.split('-').map(Number);
  const year = parts[0]!;
  const month = parts[1]!;
  const day = parts[2]!;
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function validateDateRangeAndTime(input: {
  startDate?: unknown;
  endDate?: unknown;
  startTime?: unknown;
  endTime?: unknown;
}): { startDate: string; endDate: string; startTime: string; endTime: string } {
  const today = new Date().toISOString().split('T')[0]!;
  const startDate = input.startDate === undefined || input.startDate === '' ? today : String(input.startDate);
  const endDate = input.endDate === undefined || input.endDate === '' ? today : String(input.endDate);
  const startTime = input.startTime === undefined || input.startTime === '' ? '08:00:00' : String(input.startTime);
  const endTime = input.endTime === undefined || input.endTime === '' ? '16:00:59' : String(input.endTime);

  const startMs = parseStrictDate(startDate);
  const endMs = parseStrictDate(endDate);

  if (startMs === null || endMs === null) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid date format (expected YYYY-MM-DD)',
    });
  }

  if (startMs > endMs) {
    throw createError({
      statusCode: 400,
      statusMessage: 'startDate must be less than or equal to endDate',
    });
  }

  const diffDays = (endMs - startMs) / (24 * 60 * 60 * 1000);
  if (diffDays > MAX_RANGE_DAYS) {
    throw createError({
      statusCode: 400,
      statusMessage: `Date range must not exceed ${MAX_RANGE_DAYS} days`,
    });
  }

  if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid time format (expected HH:MM:SS)',
    });
  }

  return { startDate, endDate, startTime, endTime };
}

export function setBoundedCache<T extends { expiresAt: number }>(
  cache: Map<string, T>,
  key: string,
  entry: T,
  maxEntries = 100
): void {
  const now = Date.now();
  if (cache.size >= maxEntries && !cache.has(key)) {
    for (const [k, v] of cache) {
      if (v.expiresAt <= now) {
        cache.delete(k);
      }
    }
    while (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  }
  cache.set(key, entry);
}
