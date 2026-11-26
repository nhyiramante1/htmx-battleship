import { GameError, type Board, type CellView, type Coord, type Rng, type Ship, type ShotResult } from './types.js';

// One player's grid: coordinates, placing the fleet, recording shots, and
// deciding what a viewer may see. Knows nothing about turns or players. No HTTP
// and no mutation of inputs: every function returns new state.

export const BOARD_SIZE = 10;

export const FLEET: ReadonlyArray<{ name: string; length: number }> = [
  {
    name: 'Carrier',
    length: 5,
  },
  {
    name: 'Battleship',
    length: 4,
  },
  {
    name: 'Cruiser',
    length: 3,
  },
  {
    name: 'Submarine',
    length: 3,
  },
  {
    name: 'Destroyer',
    length: 2,
  },
];

// ---------- coordinates ----------

export const inBounds = (coord: Coord): boolean => {
  return (
    Number.isInteger(coord.row) &&
    Number.isInteger(coord.col) &&
    coord.row >= 0 &&
    coord.row < BOARD_SIZE &&
    coord.col >= 0 &&
    coord.col < BOARD_SIZE
  );
};

export const sameCoord = (a: Coord, b: Coord): boolean => {
  return a.row === b.row && a.col === b.col;
};

// Column letter plus 1-based row number, e.g. {row: 3, col: 1} -> "B4".
export const coordLabel = (coord: Coord): string => {
  return `${String.fromCharCode(65 + coord.col)}${coord.row + 1}`;
};

// ---------- ships and boards ----------

export const placeShips = (rng: Rng = Math.random): Ship[] => {
  const ships: Ship[] = [];
  const taken = new Set<string>();

  for (const { name, length } of FLEET) {
    let placed = false;
    for (let attempt = 0; attempt < 1000 && !placed; attempt++) {
      const horizontal = rng() < 0.5;
      const row = Math.floor(rng() * (horizontal ? BOARD_SIZE : BOARD_SIZE - length + 1));
      const col = Math.floor(rng() * (horizontal ? BOARD_SIZE - length + 1 : BOARD_SIZE));
      const cells: Coord[] = [];
      for (let i = 0; i < length; i++) {
        cells.push({
          row: horizontal ? row : row + i,
          col: horizontal ? col + i : col,
        });
      }
      if (cells.every((cell) => !taken.has(`${cell.row},${cell.col}`))) {
        cells.forEach((cell) => taken.add(`${cell.row},${cell.col}`));
        ships.push({
          name,
          cells,
        });
        placed = true;
      }
    }
    if (!placed) {
      throw new Error(`Could not place ${name}`);
    }
  }
  return ships;
};

export const newBoard = (rng: Rng = Math.random): Board => {
  return {
    ships: placeShips(rng),
    shots: [],
  };
};

const wasShot = (board: Board, coord: Coord): boolean => {
  return board.shots.some((shot) => sameCoord(shot, coord));
};

export const isSunk = (board: Board, ship: Ship): boolean => {
  return ship.cells.every((cell) => wasShot(board, cell));
};

export const allShipsSunk = (board: Board): boolean => {
  return board.ships.every((ship) => isSunk(board, ship));
};

// Records one shot on a board and returns the new board plus what happened.
// Board level only: turn order and game status are checked by `takeShot`.
export const recordShot = (
  board: Board,
  target: Coord,
): { board: Board; result: ShotResult } => {
  if (!inBounds(target)) {
    throw new GameError(400, 'That cell is off the board.');
  }
  if (wasShot(board, target)) {
    throw new GameError(409, `You already fired at ${coordLabel(target)}.`);
  }

  const next: Board = {
    ships: board.ships,
    shots: [...board.shots, target],
  };
  const ship = board.ships.find((candidate) => {
    return candidate.cells.some((cell) => sameCoord(cell, target));
  });

  if (!ship) {
    return {
      board: next,
      result: {
        outcome: 'miss',
        shipName: null,
      },
    };
  }
  return {
    board: next,
    result: {
      outcome: isSunk(next, ship) ? 'sunk' : 'hit',
      shipName: ship.name,
    },
  };
};

// Builds a grid of what a viewer may see. When `revealShips` is false, unhit
// ship cells are reported as plain water, so the secret positions never reach
// the rendering code (and therefore never reach the browser).
export const viewBoard = (board: Board, revealShips: boolean): CellView[][] => {
  const grid: CellView[][] = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    grid.push(new Array<CellView>(BOARD_SIZE).fill('water'));
  }

  for (const ship of board.ships) {
    const sunk = isSunk(board, ship);
    for (const cell of ship.cells) {
      if (sunk) {
        grid[cell.row][cell.col] = 'sunk';
      } else if (wasShot(board, cell)) {
        grid[cell.row][cell.col] = 'hit';
      } else if (revealShips) {
        grid[cell.row][cell.col] = 'ship';
      }
    }
  }
  for (const shot of board.shots) {
    if (grid[shot.row][shot.col] === 'water') {
      grid[shot.row][shot.col] = 'miss';
    }
  }
  return grid;
};
