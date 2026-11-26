// The shapes of Battleship state, shared by the board and match logic, the
// views, and the routes. No logic lives here.

export interface Coord {
  row: number;
  col: number;
}

export interface Ship {
  name: string;
  cells: Coord[];
}

export interface Board {
  ships: Ship[];
  shots: Coord[];
}

// Who someone is: a random id that decides their seat (it is never shown and is
// not the session id), and the display name they chose.
export interface Viewer {
  id: string;
  name: string;
}

// A seated player. `name` is a snapshot of the display name at the time they
// created or joined the game; renaming later does not change it.
export interface Player extends Viewer {
  board: Board;
}

export type GameStatus = 'waiting' | 'playing' | 'over';

export interface Game {
  id: string;
  creator: string;
  players: Player[];
  // Index into `players` of whoever fires next.
  turn: number;
  status: GameStatus;
  winner: string | null;
  // Bumped on every change; used as the SSE event id.
  version: number;
  // Human-readable summary of the latest action.
  message: string;
  createdAt: number;
}

export type Rng = () => number;

export type ShotOutcome = 'miss' | 'hit' | 'sunk';

export interface ShotResult {
  outcome: ShotOutcome;
  shipName: string | null;
}

export type CellView = 'water' | 'ship' | 'hit' | 'miss' | 'sunk';

export class GameError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
