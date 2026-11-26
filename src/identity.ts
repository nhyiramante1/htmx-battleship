import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { randomUUID } from 'node:crypto';

// The browser holds only an opaque, random session id. The display name lives
// here on the server, so editing the cookie cannot make you someone else: an id
// the server never issued simply finds no session.
const COOKIE_NAME = 'session';
const MAX_NAME_LENGTH = 24;

// Session id -> display name. In memory, like the games: a restart clears both.
const sessions = new Map<string, string>();

const sessionIdOf = (req: Request): string | undefined => {
  return parseCookies(req.headers.cookie)[COOKIE_NAME];
};

export const parseCookies = (header: string | undefined): Record<string, string> => {
  const cookies: Record<string, string> = {};
  for (const pair of (header ?? '').split(';')) {
    const index = pair.indexOf('=');
    if (index === -1) {
      continue;
    }
    const key = pair.slice(0, index).trim();
    try {
      cookies[key] = decodeURIComponent(pair.slice(index + 1).trim());
    } catch {
      // Ignore malformed values.
    }
  }
  return cookies;
};

// Returns the cleaned name, or null if it is not acceptable.
export const cleanName = (raw: unknown): string | null => {
  if (typeof raw !== 'string') {
    return null;
  }
  const name = raw.trim().replace(/\s+/g, ' ');
  // eslint-disable-next-line no-control-regex
  if (name.length === 0 || name.length > MAX_NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) {
    return null;
  }
  return name;
};

// The display name for this request's session, or null if it has none.
export const viewerOf = (req: Request): string | null => {
  const sessionId = sessionIdOf(req);
  if (sessionId === undefined) {
    return null;
  }
  return sessions.get(sessionId) ?? null;
};

// Gives this browser the (already cleaned) name. An existing session keeps its
// id and only changes its name; otherwise a new random session id is issued.
// httpOnly: page scripts cannot read the id, since it works like a password.
export const setViewer = (req: Request, res: Response, name: string): void => {
  const existing = sessionIdOf(req);
  const sessionId = existing !== undefined && sessions.has(existing) ? existing : randomUUID();
  sessions.set(sessionId, name);
  res.cookie(COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
};

// For tests: forget every session.
export const clearSessions = (): void => {
  sessions.clear();
};

// Only allow redirects to paths on this site.
export const safeRedirectPath = (next: unknown): string => {
  if (
    typeof next === 'string' &&
    next.startsWith('/') &&
    !next.startsWith('//') &&
    !next.includes('\\')
  ) {
    return next;
  }
  return '/lobby';
};

// A page-route handler that only runs for a visitor with a valid name.
export type ViewerHandler = (
  req: Request,
  res: Response,
  viewer: string,
  next: NextFunction,
) => void;

// Page-route guard: anyone without a name is sent to pick one first. The name
// is checked here and passed to `handler` as an argument, so TypeScript narrows
// it to `string` and route handlers need no `as string` cast.
export const withViewer = (handler: ViewerHandler): RequestHandler => {
  return (req, res, next) => {
    const viewer = viewerOf(req);
    if (viewer === null) {
      res.redirect(`/?next=${encodeURIComponent(req.originalUrl)}`);
      return;
    }
    handler(req, res, viewer, next);
  };
};
