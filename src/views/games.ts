import { BOARD_SIZE, coordLabel, viewBoard } from '../game/board.js';
import { seatOf } from '../game/rules.js';
import type { CellView, Game, Viewer } from '../game/types.js';
import { html, SafeHtml } from './html.js';
import { layoutPage } from './layout.js';

// The game page and the #game-panel fragment (boards, status, notices), served by
// routes/games.ts and pushed to each viewer over SSE.

const COLUMN_LETTERS = Array.from(
  {
    length: BOARD_SIZE,
  },
  (_, col) => {
    return String.fromCharCode(65 + col);
  },
);

const CELL_DESCRIPTIONS: Record<CellView, string> = {
  water: 'open water',
  ship: 'your ship',
  hit: 'hit',
  miss: 'miss',
  sunk: 'sunk ship',
};

const CELL_SYMBOLS: Record<CellView, string> = {
  water: '',
  ship: '',
  hit: '✕',
  miss: '•',
  sunk: '✕',
};

const cellHtml = (
  cell: CellView,
  row: number,
  col: number,
  fireable: boolean,
): SafeHtml => {
  const label = coordLabel({
    row,
    col,
  });
  if (fireable && cell === 'water') {
    return html`<button
      type="submit"
      name="cell"
      value="${row},${col}"
      class="cell cell--water cell--fireable"
      aria-label="Fire at ${label}"
    ></button>`;
  }
  return html`<span
    class="cell cell--${cell}"
    role="img"
    aria-label="${label}: ${CELL_DESCRIPTIONS[cell]}"
    >${CELL_SYMBOLS[cell]}</span
  >`;
};

const boardHtml = (title: string, cells: CellView[][], fireable: boolean): SafeHtml => {
  return html`<section class="board-wrap">
    <h3>${title}</h3>
    <div class="board">
      <span class="board__label"></span>
      ${COLUMN_LETTERS.map((letter) => html`<span class="board__label">${letter}</span>`)}
      ${cells.map((cellRow, row) => {
        return html`<span class="board__label">${row + 1}</span>${cellRow.map((cell, col) => {
          return cellHtml(cell, row, col, fireable);
        })}`;
      })}
    </div>
  </section>`;
};

const gameStatusText = (game: Game, seat: number): string => {
  if (game.status === 'waiting') {
    return 'Waiting for an opponent to join…';
  }
  if (game.status === 'over') {
    return `${game.winner} wins!`;
  }
  const current = game.players[game.turn].name;
  if (seat === -1) {
    return `${current}'s turn.`;
  }
  return seat === game.turn
    ? 'Your turn: pick a cell to fire at.'
    : `Waiting for ${current} to fire…`;
};

// The contents of #game-panel. This is the fragment that both the initial page
// render and every SSE event / POST response swap in. The viewer's player id
// decides what is revealed: ship positions are only ever passed to a board's owner.
export const gamePanel = (
  game: Game,
  viewerId: string | null,
  notice: string | null = null,
): SafeHtml => {
  const seat = seatOf(game, viewerId);
  const myTurn = game.status === 'playing' && seat === game.turn;

  let boards: SafeHtml;
  if (seat === -1) {
    boards = html`${game.players.map((player) => {
      return boardHtml(`${player.name}'s waters`, viewBoard(player.board, false), false);
    })}`;
  } else {
    const mine = game.players[seat];
    const theirs = game.players[1 - seat];
    boards = html`${boardHtml('Your fleet', viewBoard(mine.board, true), false)}
      ${theirs === undefined
        ? ''
        : html`<form
            method="post"
            action="/games/${game.id}/fire"
            hx-post="/games/${game.id}/fire"
            hx-target="#game-panel"
            hx-swap="innerHTML"
          >
            ${boardHtml(`${theirs.name}'s waters`, viewBoard(theirs.board, false), myTurn)}
          </form>`}`;
  }

  // The player names live inside the panel, so the same SSE and HTMX swaps that
  // update the boards also update them (for example when an opponent joins).
  return html`<p class="game-players">
      ${game.players.map((player) => player.name).join(' vs ')} · <a href="/lobby">Lobby</a>
    </p>
    <p class="status" aria-live="polite">${gameStatusText(game, seat)}</p>
    <p class="muted">${game.message}</p>
    ${notice === null ? '' : html`<p class="notice notice--error" role="alert">${notice}</p>`}
    ${seat === -1 && game.status === 'waiting' && viewerId !== null
      ? html`<form method="post" action="/games/${game.id}/join">
          <button type="submit">Join this game</button>
        </form>`
      : ''}
    <div class="boards">${boards}</div>
    ${game.status === 'over' ? html`<p><a class="button" href="/lobby">Back to the lobby</a></p>` : ''}`;
};

export const gamePage = (
  game: Game,
  viewer: Viewer,
  notice: string | null = null,
): SafeHtml => {
  return layoutPage(
    `Game ${game.id}`,
    viewer.name,
    html`<section class="card">
      <h1>Game <code>${game.id}</code></h1>
      <div id="game-panel" sse-connect="/games/${game.id}/events" sse-swap="panel">
        ${gamePanel(game, viewer.id, notice)}
      </div>
    </section>`,
  );
};
