import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env, isProd } from '../config/env';
import { Admin } from '../models';
import { forbidden, unauthorized } from '../lib/httpError';

export const AUTH_COOKIE = 'kd_admin';

const parseDurationMs = (v: string) => {
  const m = /^(\d+)([smhd])$/.exec(v);
  if (!m) return 12 * 3600 * 1000;
  const n = Number(m[1]);
  return n * { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 's' | 'm' | 'h' | 'd'];
};

export function issueAuthCookie(res: Response, adminId: number) {
  const token = jwt.sign({ sub: String(adminId) }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict',
    path: '/',
    maxAge: parseDurationMs(env.JWT_EXPIRES_IN),
  });
}

export function clearAuthCookie(res: Response) {
  res.clearCookie(AUTH_COOKIE, { httpOnly: true, secure: isProd, sameSite: 'strict', path: '/' });
}

/**
 * Protects admin APIs: valid JWT cookie, active admin, token issued after the last password change.
 * State-changing requests must also carry X-Requested-With (simple CSRF defence on top of SameSite=Strict).
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) throw unauthorized();

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch {
    throw unauthorized('Session expired, please log in again');
  }

  const admin = await Admin.findByPk(Number(payload.sub));
  if (!admin || !admin.isActive) throw unauthorized();
  if (admin.passwordChangedAt && payload.iat && payload.iat * 1000 < admin.passwordChangedAt.getTime() - 1000) {
    throw unauthorized('Password changed, please log in again');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Requested-With') !== 'XMLHttpRequest') {
    throw forbidden('Missing X-Requested-With header');
  }

  req.admin = admin;
  next();
}

export const adminId = (req: Request) => {
  if (!req.admin) throw unauthorized();
  return req.admin.id;
};
