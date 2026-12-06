import crypto from 'node:crypto';

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/** 32 random bytes encoded as base64url = 43 chars. */
export const isValidDeviceToken = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t);

export const maskMobile = (m: string) => (m.length === 10 ? `${m.slice(0, 2)}XXXXX${m.slice(7)}` : 'XXXXXXXXXX');
