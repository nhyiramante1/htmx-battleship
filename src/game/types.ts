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

export interface Player {
  name: string;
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
