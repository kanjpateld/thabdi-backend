import type { Admin } from '../models/admin';

declare global {
  namespace Express {
    interface Request {
      admin?: Admin;
      valid?: { body?: unknown; query?: unknown; params?: unknown };
    }
  }
}

export {};
