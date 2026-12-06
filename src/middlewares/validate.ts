import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';

type Source = 'body' | 'query' | 'params';

/**
 * Validate a request part with zod. The parsed (typed, transformed) value is stored on
 * `req.valid[source]` so handlers never read unvalidated input.
 */
export const validate =
  (schema: ZodTypeAny, source: Source = 'body') =>
  (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.parse(req[source] ?? {});
    req.valid = { ...(req.valid ?? {}), [source]: parsed };
    next();
  };

export const body = <S extends ZodTypeAny>(req: Request, _schema?: S) => req.valid?.body as z.infer<S>;
export const query = <S extends ZodTypeAny>(req: Request, _schema?: S) => req.valid?.query as z.infer<S>;
export const params = <S extends ZodTypeAny>(req: Request, _schema?: S) => req.valid?.params as z.infer<S>;
