import type { Request, RequestHandler, Response } from 'express';
import { Router } from 'express';
import { joinGame, takeShot } from '../game/rules.js';
import { GameError, type Coord, type Game, type Viewer } from '../game/types.js';
import { publish, subscribe } from '../hub.js';
import { viewerOf, withViewer } from '../identity.js';
import { getGame, saveGame } from '../store.js';
import { gamePage, gamePanel } from '../views/games.js';

export const gameRoutes = Router();

const isHtmx = (req: Request): boolean => {
  return req.get('HX-Request') === 'true';
};

const findGame = (req: Request): Game | undefined => {
  return getGame(String(req.params.id));
};

// A page-route handler that only runs for a named viewer and an existing game.
type GameHandler = (req: Request, res: Response, game: Game, viewer: Viewer) => void;

// The name is checked first (no name: redirect to the name page, even for an
// unknown game), then the game (unknown id: fall through to the 404 page). Both
// checked values are passed to `handler` as arguments.
const withViewerAndGame = (handler: GameHandler): RequestHandler => {
  return withViewer((req, res, viewer, next) => {
    const game = findGame(req);
    if (!game) {
      next();
      return;
    }
    handler(req, res, game, viewer);
  });
};

// "3,4" -> {row: 3, col: 4}. Anything else is a bad request.
const parseCell = (raw: unknown): Coord => {
  const match = typeof raw === 'string' ? /^(\d{1,2}),(\d{1,2})$/.exec(raw) : null;
  if (!match) {
    throw new GameError(400, 'Choose a cell on the board.');
  }
  return {
    row: Number(match[1]),
    col: Number(match[2]),
  };
};

// Tell everyone watching this game (and the lobby, when its summary changed).
const broadcastGameUpdate = (game: Game, lobbyChanged: boolean): void => {
  publish(`game:${game.id}`, game.version);
  if (lobbyChanged) {
    publish('lobby');
  }
};

// Answers a state-changing request. HTMX callers get just the updated panel;
// plain form posts get a redirect (success) or the full page (failure).
const sendActionResult = (
  req: Request,
  res: Response,
  game: Game,
  viewer: Viewer,
  error: GameError | null,
): void => {
  const status = error?.status ?? 200;
  const notice = error?.message ?? null;
  if (isHtmx(req)) {
    res.status(status).send(gamePanel(game, viewer.id, notice).value);
  } else if (error) {
    res.status(status).send(gamePage(game, viewer, notice).value);
  } else {
    res.redirect(303, `/games/${game.id}`);
  }
};

gameRoutes.get(
  '/games/:id',
  withViewerAndGame((req, res, game, viewer) => {
    res.send(gamePage(game, viewer).value);
  }),
);

gameRoutes.post(
  '/games/:id/join',
  withViewerAndGame((req, res, game, viewer) => {
    try {
      const updated = joinGame(game, viewer);
      if (updated !== game) {
        saveGame(updated);
        broadcastGameUpdate(updated, true);
      }
      sendActionResult(req, res, updated, viewer, null);
    } catch (error) {
      if (!(error instanceof GameError)) {
        throw error;
      }
      sendActionResult(req, res, game, viewer, error);
    }
  }),
);

gameRoutes.post(
  '/games/:id/fire',
  withViewerAndGame((req, res, game, viewer) => {
    try {
      const updated = takeShot(game, viewer.id, parseCell(req.body?.cell));
      saveGame(updated);
      broadcastGameUpdate(updated, updated.status === 'over');
      sendActionResult(req, res, updated, viewer, null);
    } catch (error) {
      if (!(error instanceof GameError)) {
        throw error;
      }
      sendActionResult(req, res, game, viewer, error);
    }
  }),
);

// Not wrapped: an EventSource cannot follow a redirect to the name form, so the
// order is game first (404), then name (401).
gameRoutes.get('/games/:id/events', (req, res, next) => {
  const game = findGame(req);
  if (!game) {
    next();
    return;
  }
  const viewer = viewerOf(req);
  if (viewer === null) {
    res.status(401).send('Choose a name first.');
    return;
  }
  subscribe(
    `game:${game.id}`,
    res,
    {
      viewer: viewer.id,
      event: 'panel',
      // Look the game up again at send time so every event is current.
      render: (who) => {
        return gamePanel(getGame(game.id) ?? game, who).value;
      },
    },
    game.version,
  );
});
