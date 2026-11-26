import { seatOf } from '../game/rules.js';
import type { Game, Viewer } from '../game/types.js';
import { html, SafeHtml } from './html.js';
import { layoutPage } from './layout.js';

// The lobby page and its game list fragment (also pushed over SSE), served by
// routes/lobby.ts.

const lobbyStatusLabel = (game: Game): string => {
  if (game.status === 'waiting') {
    return 'Waiting for an opponent';
  }
  if (game.status === 'over') {
    return `Finished, ${game.winner} won`;
  }
  return 'In progress';
};

const lobbyAction = (game: Game, viewerId: string | null): SafeHtml => {
  if (seatOf(game, viewerId) !== -1) {
    return html`<a class="button" href="/games/${game.id}">Open</a>`;
  }
  if (game.status === 'waiting') {
    return html`<form method="post" action="/games/${game.id}/join">
      <button type="submit">Join</button>
    </form>`;
  }
  return html`<a class="button button--secondary" href="/games/${game.id}">Watch</a>`;
};

export const lobbyList = (games: Game[], viewerId: string | null): SafeHtml => {
  if (games.length === 0) {
    return html`<p class="muted">No games yet. Create one to get started.</p>`;
  }
  return html`<ul class="game-list">
    ${games.map((game) => {
      return html`<li class="game-row">
        <div>
          <strong>${game.players.map((player) => player.name).join(' vs ')}</strong>
          <span class="muted">${lobbyStatusLabel(game)}</span>
        </div>
        ${lobbyAction(game, viewerId)}
      </li>`;
    })}
  </ul>`;
};

export const lobbyPage = (games: Game[], viewer: Viewer): SafeHtml => {
  return layoutPage(
    'Lobby',
    viewer.name,
    html`<section class="card">
      <h1>Lobby</h1>
      <form method="post" action="/games">
        <button type="submit">Create a new game</button>
      </form>
    </section>
    <section class="card">
      <h2>Games</h2>
      <div id="lobby" sse-connect="/lobby/events" sse-swap="games">
        ${lobbyList(games, viewer.id)}
      </div>
    </section>`,
  );
};
