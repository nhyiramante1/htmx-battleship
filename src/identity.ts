import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { Viewer } from './game/types.js';

// The browser holds only an opaque, random session id. Who the visitor is lives
// here on the server, so editing the cookie cannot make you someone else: an id
// the server never issued simply finds no session.
const COOKIE_NAME = 'session';
const MAX_NAME_LENGTH = 24;

// Session id -> viewer (a separate random player id, plus the display name).
// The session id is a credential and stays in the cookie; only the player id
// goes into game state. In memory, like the games: a restart clears both.
const sessions = new Map<string, Viewer>();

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

// The viewer for this request's session, or null if it has none.
export const viewerOf = (req: Request): Viewer | null => {
  const sessionId = sessionIdOf(req);
  if (sessionId === undefined) {
    return null;
  }
  return sessions.get(sessionId) ?? null;
};

// Gives this browser the (already cleaned) name. An existing session keeps its
// session id and player id and only changes its name, so the player keeps their
// seats; otherwise a new session with a new player id is created.
// httpOnly: page scripts cannot read the session id, since it works like a password.
export const setViewer = (req: Request, res: Response, name: string): void => {
  const cookieId = sessionIdOf(req);
  const current = cookieId === undefined ? undefined : sessions.get(cookieId);
  const sessionId = cookieId !== undefined && current !== undefined ? cookieId : randomUUID();
  sessions.set(sessionId, {
    id: current?.id ?? randomUUID(),
    name,
  });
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

// A page-route handler that only runs for a visitor with a session.
export type ViewerHandler = (
  req: Request,
  res: Response,
  viewer: Viewer,
  next: NextFunction,
) => void;

// Page-route guard: anyone without a name is sent to pick one first. The viewer
// is checked here and passed to `handler` as an argument, so TypeScript narrows
// it to `Viewer` and route handlers need no cast.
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
