import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BOARD_SIZE,
  FLEET,
  allShipsSunk,
  coordLabel,
  inBounds,
  isSunk,
  newBoard,
  placeShips,
  recordShot,
  sameCoord,
  viewBoard,
} from './board.js';
import { GameError, type Board } from './types.js';
import { at, destroyerBoard, errorWithStatus, seeded } from '../testutil.js';

const totalShipCells = FLEET.reduce((sum, ship) => sum + ship.length, 0);

describe('placeShips', () => {
  it('places every ship in bounds without overlap', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const ships = placeShips(seeded(seed));
      assert.equal(ships.length, FLEET.length);
      const keys = new Set<string>();
      for (const ship of ships) {
        for (const cell of ship.cells) {
          assert.ok(cell.row >= 0 && cell.row < BOARD_SIZE);
          assert.ok(cell.col >= 0 && cell.col < BOARD_SIZE);
          keys.add(`${cell.row},${cell.col}`);
        }
      }
      assert.equal(keys.size, totalShipCells);
    }
  });

  it('keeps each ship in a straight line', () => {
    for (const ship of placeShips(seeded(7))) {
      const rows = new Set(ship.cells.map((cell) => cell.row));
      const cols = new Set(ship.cells.map((cell) => cell.col));
      assert.ok(rows.size === 1 || cols.size === 1);
    }
  });
});

describe('recordShot', () => {
  const board: Board = {
    ships: [
      {
        name: 'Destroyer',
        cells: [
          {
            row: 0,
            col: 0,
          },
          {
            row: 0,
            col: 1,
          },
        ],
      },
    ],
    shots: [],
  };

  it('reports a miss', () => {
    const { result } = recordShot(board, {
      row: 5,
      col: 5,
    });
    assert.equal(result.outcome, 'miss');
  });

  it('reports a hit, then a sunk ship', () => {
    const first = recordShot(board, {
      row: 0,
      col: 0,
    });
    assert.equal(first.result.outcome, 'hit');
    const second = recordShot(first.board, {
      row: 0,
      col: 1,
    });
    assert.equal(second.result.outcome, 'sunk');
    assert.equal(second.result.shipName, 'Destroyer');
    assert.ok(allShipsSunk(second.board));
  });

  it('does not mutate the original board', () => {
    recordShot(board, {
      row: 0,
      col: 0,
    });
    assert.equal(board.shots.length, 0);
  });

  it('rejects out-of-bounds and repeated shots', () => {
    assert.throws(
      () => {
        recordShot(board, {
          row: 10,
          col: 0,
        });
      },
      (error: unknown) => error instanceof GameError && error.status === 400,
    );
    const { board: after } = recordShot(board, {
      row: 3,
      col: 3,
    });
    assert.throws(
      () => {
        recordShot(after, {
          row: 3,
          col: 3,
        });
      },
      (error: unknown) => error instanceof GameError && error.status === 409,
    );
  });
});

describe('viewBoard', () => {
  it('never reveals unhit ships when hidden', () => {
    const board: Board = {
      ships: placeShips(seeded(3)),
      shots: [],
    };
    const hidden = viewBoard(board, false).flat();
    assert.ok(hidden.every((cell) => cell === 'water'));
  });

  it('shows unhit ships to the owner', () => {
    const board: Board = {
      ships: placeShips(seeded(3)),
      shots: [],
    };
    const shown = viewBoard(board, true).flat();
    assert.equal(shown.filter((cell) => cell === 'ship').length, totalShipCells);
  });

  it('shows hits and misses even when hidden, and reveals sunk ships', () => {
    const board: Board = {
      ships: [
        {
          name: 'Destroyer',
          cells: [
            {
              row: 0,
              col: 0,
            },
            {
              row: 0,
              col: 1,
            },
          ],
        },
      ],
      shots: [
        {
          row: 0,
          col: 0,
        },
        {
          row: 4,
          col: 4,
        },
      ],
    };
    const grid = viewBoard(board, false);
    assert.equal(grid[0][0], 'hit');
    assert.equal(grid[0][1], 'water');
    assert.equal(grid[4][4], 'miss');

    const sunk = viewBoard(
      {
        ...board,
        shots: [
          ...board.shots,
          {
            row: 0,
            col: 1,
          },
        ],
      },
      false,
    );
    assert.equal(sunk[0][0], 'sunk');
    assert.equal(sunk[0][1], 'sunk');
  });
});

describe('coordLabel', () => {
  it('formats a column letter and row number', () => {
    assert.equal(
      coordLabel({
        row: 3,
        col: 1,
      }),
      'B4',
    );
  });
});

describe('inBounds', () => {
  it('accepts all four corners', () => {
    for (const coord of [at(0, 0), at(0, 9), at(9, 0), at(9, 9)]) {
      assert.ok(inBounds(coord));
    }
  });

  it('rejects coordinates just outside the board', () => {
    for (const coord of [at(-1, 0), at(0, -1), at(10, 0), at(0, 10), at(10, 10)]) {
      assert.ok(!inBounds(coord));
    }
  });

  it('rejects non-integers', () => {
    for (const coord of [at(1.5, 2), at(2, 0.1), at(Number.NaN, 0), at(0, Infinity)]) {
      assert.ok(!inBounds(coord));
    }
  });
});

describe('sameCoord', () => {
  it('compares both row and column', () => {
    assert.ok(sameCoord(at(2, 3), at(2, 3)));
    assert.ok(!sameCoord(at(2, 3), at(3, 2)));
    assert.ok(!sameCoord(at(2, 3), at(2, 4)));
    assert.ok(!sameCoord(at(2, 3), at(1, 3)));
  });
});

describe('coordLabel edges', () => {
  it('labels the corners', () => {
    assert.equal(coordLabel(at(0, 0)), 'A1');
    assert.equal(coordLabel(at(9, 9)), 'J10');
    assert.equal(coordLabel(at(9, 0)), 'A10');
    assert.equal(coordLabel(at(0, 9)), 'J1');
  });
});

describe('placeShips edge cases', () => {
  it('gives each ship its fleet name and length, in fleet order', () => {
    const ships = placeShips(seeded(11));
    assert.deepEqual(
      ships.map((ship) => ship.name),
      FLEET.map((ship) => ship.name),
    );
    assert.deepEqual(
      ships.map((ship) => ship.cells.length),
      FLEET.map((ship) => ship.length),
    );
  });

  it('is deterministic for a given seed and varies between seeds', () => {
    assert.deepEqual(placeShips(seeded(5)), placeShips(seeded(5)));
    assert.notDeepEqual(placeShips(seeded(5)), placeShips(seeded(6)));
  });

  it('lays cells out consecutively', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const ship of placeShips(seeded(seed))) {
        const horizontal = ship.cells.every((cell) => cell.row === ship.cells[0].row);
        ship.cells.forEach((cell, index) => {
          assert.equal(cell.row, ship.cells[0].row + (horizontal ? 0 : index));
          assert.equal(cell.col, ship.cells[0].col + (horizontal ? index : 0));
        });
      }
    }
  });

  it('uses both orientations across seeds', () => {
    const orientations = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      for (const ship of placeShips(seeded(seed))) {
        orientations.add(ship.cells[0].row === ship.cells[1].row ? 'horizontal' : 'vertical');
      }
    }
    assert.deepEqual([...orientations].sort(), ['horizontal', 'vertical']);
  });

  it('gives up with an error if ships cannot be placed', () => {
    // An RNG stuck at 0 always proposes the same spot, so the second ship collides.
    assert.throws(() => placeShips(() => 0), /Could not place Battleship/);
  });
});

describe('newBoard', () => {
  it('starts with a full fleet and no shots', () => {
    const board = newBoard(seeded(2));
    assert.equal(board.ships.length, FLEET.length);
    assert.deepEqual(board.shots, []);
  });
});

describe('isSunk and allShipsSunk', () => {
  it('needs every cell of a ship to be hit', () => {
    const board = destroyerBoard();
    const ship = board.ships[0];
    assert.ok(!isSunk(board, ship));
    assert.ok(
      !isSunk(
        {
          ...board,
          shots: [at(0, 0)],
        },
        ship,
      ),
    );
    assert.ok(
      isSunk(
        {
          ...board,
          shots: [at(0, 1), at(0, 0)],
        },
        ship,
      ),
    );
  });

  it('is not over until every ship is sunk', () => {
    const board: Board = {
      ships: [...destroyerBoard(0).ships, ...destroyerBoard(5).ships],
      shots: [at(0, 0), at(0, 1)],
    };
    assert.ok(!allShipsSunk(board));
    assert.ok(
      allShipsSunk({
        ...board,
        shots: [...board.shots, at(5, 0), at(5, 1)],
      }),
    );
  });

  it('is not over on a fresh board', () => {
    assert.ok(!allShipsSunk(newBoard(seeded(4))));
  });
});

describe('recordShot edge cases', () => {
  const board = destroyerBoard();

  it('rejects every kind of off-board target with 400', () => {
    for (const target of [at(-1, 0), at(0, -1), at(0, 10), at(1.5, 1), at(Number.NaN, 0)]) {
      assert.throws(() => recordShot(board, target), errorWithStatus(400, /off the board/));
    }
  });

  it('names the cell in the repeated-shot error', () => {
    const { board: after } = recordShot(board, at(2, 2));
    assert.throws(() => recordShot(after, at(2, 2)), errorWithStatus(409, /C3/));
  });

  it('rejects a repeat shot at a hit cell too', () => {
    const { board: after } = recordShot(board, at(0, 0));
    assert.throws(() => recordShot(after, at(0, 0)), errorWithStatus(409));
  });

  it('reports the ship name on a hit and null on a miss', () => {
    assert.equal(recordShot(board, at(0, 0)).result.shipName, 'Destroyer');
    assert.equal(recordShot(board, at(7, 7)).result.shipName, null);
  });

  it('appends shots in order and leaves the ships untouched', () => {
    const first = recordShot(board, at(1, 1));
    const second = recordShot(first.board, at(2, 2));
    assert.deepEqual(second.board.shots, [at(1, 1), at(2, 2)]);
    assert.equal(second.board.ships, board.ships);
  });

  it('says hit rather than sunk while another cell remains', () => {
    const twoShips: Board = {
      ships: [...destroyerBoard(0).ships, ...destroyerBoard(5).ships],
      shots: [],
    };
    const first = recordShot(twoShips, at(0, 0));
    assert.equal(first.result.outcome, 'hit');
    const second = recordShot(first.board, at(0, 1));
    assert.equal(second.result.outcome, 'sunk');
    assert.ok(!allShipsSunk(second.board));
  });
});

describe('viewBoard edge cases', () => {
  it('is always a 10x10 grid', () => {
    const grid = viewBoard(newBoard(seeded(1)), true);
    assert.equal(grid.length, BOARD_SIZE);
    assert.ok(grid.every((row) => row.length === BOARD_SIZE));
  });

  it('is all water for an empty board with no ships revealed', () => {
    const empty: Board = {
      ships: [],
      shots: [],
    };
    const grid = viewBoard(empty, true).flat();
    assert.ok(grid.every((cell) => cell === 'water'));
  });

  it('shows an owner their hits, misses, and remaining ship cells', () => {
    const board: Board = {
      ...destroyerBoard(),
      shots: [at(0, 0), at(3, 3)],
    };
    const grid = viewBoard(board, true);
    assert.equal(grid[0][0], 'hit');
    assert.equal(grid[0][1], 'ship');
    assert.equal(grid[3][3], 'miss');
  });

  it('marks a sunk ship as sunk for everyone', () => {
    const board: Board = {
      ...destroyerBoard(),
      shots: [at(0, 0), at(0, 1)],
    };
    for (const reveal of [true, false]) {
      const grid = viewBoard(board, reveal);
      assert.equal(grid[0][0], 'sunk');
      assert.equal(grid[0][1], 'sunk');
    }
  });

  it('does not reveal a neighboring ship when one ship sinks', () => {
    const board: Board = {
      ships: [...destroyerBoard(0).ships, ...destroyerBoard(1).ships],
      shots: [at(0, 0), at(0, 1)],
    };
    const grid = viewBoard(board, false);
    assert.equal(grid[0][0], 'sunk');
    assert.equal(grid[1][0], 'water');
    assert.equal(grid[1][1], 'water');
  });

  it('returns a fresh grid each call', () => {
    const board = destroyerBoard();
    const first = viewBoard(board, false);
    first[5][5] = 'miss';
    assert.equal(viewBoard(board, false)[5][5], 'water');
  });
});
