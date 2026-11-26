import { Router } from 'express';
import { createGame } from '../game/rules.js';
import { subscribe, publish } from '../hub.js';
import { viewerOf, withViewer } from '../identity.js';
import { listGames, newGameId, saveGame } from '../store.js';
import { lobbyList, lobbyPage } from '../views/lobby.js';

export const lobbyRoutes = Router();

lobbyRoutes.get(
  '/lobby',
  withViewer((req, res, viewer) => {
    res.send(lobbyPage(listGames(), viewer).value);
  }),
);

// Not wrapped: an EventSource cannot follow a redirect, so it gets a 401.
lobbyRoutes.get('/lobby/events', (req, res) => {
  const viewer = viewerOf(req);
  if (viewer === null) {
    res.status(401).send('Choose a name first.');
    return;
  }
  subscribe('lobby', res, {
    viewer: viewer.id,
    event: 'games',
    render: (who) => {
      return lobbyList(listGames(), who).value;
    },
  });
});

lobbyRoutes.post(
  '/games',
  withViewer((req, res, viewer) => {
    const game = createGame(newGameId(), viewer);
    saveGame(game);
    publish('lobby');
    res.redirect(303, `/games/${game.id}`);
  }),
);
