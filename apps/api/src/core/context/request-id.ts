import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';
const VALID_ID = /^[A-Za-z0-9._-]{8,64}$/;
const REQUEST_ID = Symbol('requestId');

type RequestWithId = IncomingMessage & { [REQUEST_ID]?: string };

/**
 * One request ID per request, shared by logs, the CLS context, error bodies and the
 * X-Request-Id response header. A well-formed incoming X-Request-Id is reused so a
 * request can be traced from the web server through the API.
 */
export function resolveRequestId(req: IncomingMessage, res?: ServerResponse): string {
  const r = req as RequestWithId;
  if (!r[REQUEST_ID]) {
    const incoming = req.headers[REQUEST_ID_HEADER];
    const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
    r[REQUEST_ID] = candidate && VALID_ID.test(candidate) ? candidate : randomUUID();
  }
  // The ID may be created before the response is available; set the header once it is.
  if (res && !res.headersSent && !res.hasHeader('X-Request-Id')) {
    res.setHeader('X-Request-Id', r[REQUEST_ID]);
  }
  return r[REQUEST_ID];
}
