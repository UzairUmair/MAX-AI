import type { RequestHandler, ErrorRequestHandler } from "express";

/** Express 4 does not forward rejected async route promises automatically. */
export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req, res, next) => { Promise.resolve().then(() => handler(req, res, next)).catch(next); };
}

export const apiErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) { res.destroy(); return; }
  const status = error?.type === "entity.too.large" ? 413 : error?.type === "entity.parse.failed" ? 400 : 500;
  res.status(status).json({ error: { code: status === 500 ? "INTERNAL_ERROR" : "INVALID_REQUEST", message: status === 413 ? "Request body is too large." : status === 400 ? "Request body must contain valid JSON." : "MAX could not complete this request. Please try again." } });
};
