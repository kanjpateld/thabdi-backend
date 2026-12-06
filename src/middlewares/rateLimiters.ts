import type { Request } from 'express';
import rateLimit from 'express-rate-limit';
import { isTest } from '../config/env';

const make = (windowMs: number, limit: number, message: string, keyGenerator?: (req: Request) => string) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => isTest,
    message: { error: { code: 'RATE_LIMITED', message } },
    ...(keyGenerator ? { keyGenerator } : {}),
  });

export const loginLimiter = make(15 * 60 * 1000, 5, 'Too many login attempts. Try again in 15 minutes.', (req) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  return `${req.ip ?? ""}:${username}`;
});

export const placeOrderLimiter = make(10 * 60 * 1000, 20, 'Too many orders from this device. Please wait a few minutes.');

export const lookupLimiter = make(15 * 60 * 1000, 10, 'Too many lookups. Please try again later.');

export const apiLimiter = make(60 * 1000, 300, 'Too many requests. Please slow down.');
