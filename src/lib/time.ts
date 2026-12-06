import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import isoWeek from 'dayjs/plugin/isoWeek.js';
import type { DateRange, DateRangeQuery } from '../common';
import { env } from '../config/env';
import { badRequest } from './httpError';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(isoWeek);

export const TZ = env.BUSINESS_TIMEZONE;

/** Current time in business timezone. */
export const nowTz = () => dayjs().tz(TZ);

/** IST calendar date (YYYY-MM-DD) of an instant. */
export const businessDateOf = (d: Date | string = new Date()) => dayjs(d).tz(TZ).format('YYYY-MM-DD');

export const todayBusinessDate = () => businessDateOf(new Date());

const fmt = (d: dayjs.Dayjs) => d.format('YYYY-MM-DD');

/** Resolve a preset or explicit from/to into an inclusive IST date range. Defaults to today. */
export function resolveRange(q: Partial<DateRangeQuery> = {}, fallback: DateRangeQuery['preset'] = 'today'): DateRange {
  if (q.from || q.to) {
    const from = q.from ?? q.to!;
    const to = q.to ?? q.from!;
    if (from > to) throw badRequest('"from" date must be before "to" date');
    if (dayjs(to).diff(dayjs(from), 'day') > 366 * 3) throw badRequest('Date range is too large (max 3 years)');
    return { from, to };
  }
  const now = nowTz();
  switch (q.preset ?? fallback) {
    case 'yesterday': {
      const y = now.subtract(1, 'day');
      return { from: fmt(y), to: fmt(y) };
    }
    case 'this_week':
      return { from: fmt(now.startOf('isoWeek')), to: fmt(now) };
    case 'this_month':
      return { from: fmt(now.startOf('month')), to: fmt(now) };
    case 'last_month': {
      const lm = now.subtract(1, 'month');
      return { from: fmt(lm.startOf('month')), to: fmt(lm.endOf('month')) };
    }
    case 'last_7_days':
      return { from: fmt(now.subtract(6, 'day')), to: fmt(now) };
    case 'last_30_days':
      return { from: fmt(now.subtract(29, 'day')), to: fmt(now) };
    case 'today':
    default:
      return { from: fmt(now), to: fmt(now) };
  }
}

export const toIso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
