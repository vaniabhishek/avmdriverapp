import type { NextFunction, Request, Response } from 'express';
import { type ZodTypeAny } from 'zod';
import { AppError } from '../shared/types/api.js';

export function validateBody(schema: ZodTypeAny) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        issue: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload.', details));
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery(schema: ZodTypeAny) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'query',
        issue: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters.', details));
    }
    res.locals.validatedQuery = parsed.data;
    next();
  };
}

export function validateParams(schema: ZodTypeAny) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'params',
        issue: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid URL parameters.', details));
    }
    res.locals.validatedParams = parsed.data;
    next();
  };
}
