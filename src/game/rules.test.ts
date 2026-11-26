import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BOARD_SIZE } from './board.js';
import { createGame, joinGame, seatOf, takeShot } from './rules.js';
import { GameError, type Board, type Coord } from './types.js';
import { at, duel, errorWithStatus, seeded, viewer } from '../testutil.js';

const allCells = (board: Board): Coord[] => {
  return board.ships.flatMap((ship) => ship.cells);
};

describe('game flow', () => {
  const started = () => {
    const game = createGame('g1', viewer('Ana'), seeded(1));
    return joinGame(game, viewer('Ben'), seeded(2));
  };

  it('starts waiting, then plays once a second player joins', () => {
    const game = createGame('g1', viewer('Ana'), seeded(1));
    assert.equal(game.status, 'waiting');
    assert.equal(joinGame(game, viewer('Ben'), seeded(2)).status, 'playing');
  });

  it('treats a repeat join by an existing player as a no-op', () => {
    const game = createGame('g1', viewer('Ana'));
    assert.equal(joinGame(game, viewer('Ana')), game);
  });

  it('rejects a third player', () => {
    assert.throws(() => joinGame(started(), viewer('Cy')), GameError);
  });

  it('enforces turn order, spectators, and waiting state', () => {
    const target = {
      row: 0,
      col: 0,
    };
    assert.throws(() => takeShot(createGame('g1', viewer('Ana')), 'Ana', target), /Waiting/);
    const game = started();
    assert.throws(() => takeShot(game, 'Ben', target), /not your turn/);
    assert.throws(() => takeShot(game, 'Cy', target), /Spectators/);
    assert.equal(takeShot(game, 'Ana', target).turn, 1);
  });

  it('ends the game when all ships are sunk', () => {
    let game = started();
    const targets = allCells(game.players[1].board);
    const misses: Coord[] = [];
    for (let col = 0; col < BOARD_SIZE; col++) {
      for (let row = 0; row < BOARD_SIZE; row++) {
        const coord = {
          row,
          col,
        };
        if (!game.players[0].board.shots.some((s) => s.row === row && s.col === col)) {
          misses.push(coord);
        }
      }
    }
    // Ana sinks everything; Ben burns shots on distinct cells of Ana's board.
    targets.forEach((cell, index) => {
      game = takeShot(game, 'Ana', cell);
      if (game.status === 'playing') {
        game = takeShot(game, 'Ben', misses[index]);
      }
    });
    assert.equal(game.status, 'over');
    assert.equal(game.winner, 'Ana');
    assert.throws(() => takeShot(game, 'Ben', misses[40]), /over/);
  });
});

describe('game creation and joining', () => {
  it('creates a waiting game with the creator in seat 0', () => {
    const game = createGame('abc', viewer('Ana'), seeded(1));
    assert.equal(game.id, 'abc');
    assert.equal(game.creator, 'Ana');
    assert.equal(game.status, 'waiting');
    assert.equal(game.winner, null);
    assert.equal(game.turn, 0);
    assert.equal(game.version, 1);
    assert.deepEqual(
      game.players.map((player) => player.name),
      ['Ana'],
    );
    assert.match(game.message, /Ana created/);
    assert.ok(game.createdAt > 0);
  });

  it('seats players by player id, not by name, and spectators at -1', () => {
    const game = joinGame(
      createGame('g', viewer('Ana', 'p1'), seeded(1)),
      viewer('Ben', 'p2'),
      seeded(2),
    );
    assert.equal(seatOf(game, 'p1'), 0);
    assert.equal(seatOf(game, 'p2'), 1);
    assert.equal(seatOf(game, 'Ana'), -1);
    assert.equal(seatOf(game, 'p3'), -1);
    assert.equal(seatOf(game, null), -1);
  });

  it('lets two people with the same name play each other, by id', () => {
    let game = joinGame(
      createGame('g', viewer('Bob', 'p1'), seeded(1)),
      viewer('Bob', 'p2'),
      seeded(2),
    );
    assert.equal(game.status, 'playing');
    assert.equal(game.players.length, 2);
    game = takeShot(game, 'p1', at(9, 9));
    assert.equal(game.turn, 1);
    assert.throws(() => takeShot(game, 'p1', at(8, 8)), errorWithStatus(409, /not your turn/));
  });

  it('uses the seated display name, not the id, in messages and as the winner', () => {
    const game = {
      ...duel(),
      players: duel().players.map((player, index) => {
        return {
          ...player,
          id: `id-${index}`,
        };
      }),
    };
    let next = takeShot(game, 'id-0', at(0, 0));
    assert.equal(next.message, 'Ana fired at A1: hit!');
    next = takeShot(next, 'id-1', at(5, 5));
    next = takeShot(next, 'id-0', at(0, 1));
    assert.equal(next.winner, 'Ana');
    assert.match(next.message, /Ana wins!$/);
  });

  it('bumps the version and announces the join without mutating the original', () => {
    const waiting = createGame('g', viewer('Ana'), seeded(1));
    const playing = joinGame(waiting, viewer('Ben'), seeded(2));
    assert.equal(playing.version, waiting.version + 1);
    assert.equal(playing.turn, 0);
    assert.match(playing.message, /Ben joined\. Ana fires first/);
    assert.equal(waiting.players.length, 1);
    assert.equal(waiting.status, 'waiting');
  });

  it('gives each player an independent board', () => {
    const game = joinGame(createGame('g', viewer('Ana'), seeded(1)), viewer('Ben'), seeded(2));
    assert.notDeepEqual(game.players[0].board.ships, game.players[1].board.ships);
  });

  it('rejects a third player with 409', () => {
    assert.throws(() => joinGame(duel(), viewer('Cy')), errorWithStatus(409, /two players/));
  });

  it('lets either seated player re-join as a no-op once playing', () => {
    const game = duel();
    assert.equal(joinGame(game, viewer('Ana')), game);
    assert.equal(joinGame(game, viewer('Ben')), game);
  });
});

describe('takeShot', () => {
  it('passes the turn after a miss and describes it', () => {
    const next = takeShot(duel(), 'Ana', at(5, 5));
    assert.equal(next.turn, 1);
    assert.equal(next.message, 'Ana fired at F6: miss.');
    assert.equal(next.status, 'playing');
  });

  it('passes the turn after a hit and describes it', () => {
    const next = takeShot(duel(), 'Ana', at(0, 0));
    assert.equal(next.turn, 1);
    assert.equal(next.message, 'Ana fired at A1: hit!');
  });

  it('announces a sunk ship by name', () => {
    let game = takeShot(duel(), 'Ana', at(0, 0));
    game = takeShot(game, 'Ben', at(5, 5));
    assert.equal(game.turn, 0);
    // Destroyer is the only ship, so sinking it also ends the game.
    game = takeShot(game, 'Ana', at(0, 1));
    assert.equal(game.message, 'Ana fired at B1 and sunk the Destroyer! Ana wins!');
  });

  it('ends the game on the final hit and does not pass the turn', () => {
    let game = takeShot(duel(), 'Ana', at(0, 0));
    game = takeShot(game, 'Ben', at(5, 5));
    game = takeShot(game, 'Ana', at(0, 1));
    assert.equal(game.status, 'over');
    assert.equal(game.winner, 'Ana');
    assert.equal(game.turn, 0);
  });

  it('lets the second player win too', () => {
    let game = takeShot(duel(), 'Ana', at(5, 5));
    game = takeShot(game, 'Ben', at(0, 0));
    game = takeShot(game, 'Ana', at(6, 6));
    game = takeShot(game, 'Ben', at(0, 1));
    assert.equal(game.status, 'over');
    assert.equal(game.winner, 'Ben');
  });

  it('bumps the version on every shot', () => {
    const game = duel();
    const next = takeShot(game, 'Ana', at(5, 5));
    assert.equal(next.version, game.version + 1);
    assert.equal(takeShot(next, 'Ben', at(5, 5)).version, game.version + 2);
  });

  it('records the shot only on the defender board and does not mutate the input', () => {
    const game = duel();
    const next = takeShot(game, 'Ana', at(5, 5));
    assert.deepEqual(next.players[1].board.shots, [at(5, 5)]);
    assert.deepEqual(next.players[0].board.shots, []);
    assert.deepEqual(game.players[1].board.shots, []);
    assert.equal(game.turn, 0);
  });

  it('rejects the wrong player, a spectator, and a second shot in a row', () => {
    const game = duel();
    assert.throws(() => takeShot(game, 'Ben', at(5, 5)), errorWithStatus(409, /not your turn/));
    assert.throws(() => takeShot(game, 'Cy', at(5, 5)), errorWithStatus(403));
    const after = takeShot(game, 'Ana', at(5, 5));
    assert.throws(() => takeShot(after, 'Ana', at(6, 6)), errorWithStatus(409, /not your turn/));
  });

  it('rejects off-board and repeated shots without changing the game', () => {
    const game = duel();
    assert.throws(() => takeShot(game, 'Ana', at(10, 0)), errorWithStatus(400));
    const after = takeShot(takeShot(game, 'Ana', at(5, 5)), 'Ben', at(5, 5));
    assert.throws(() => takeShot(after, 'Ana', at(5, 5)), errorWithStatus(409, /already fired/));
    assert.equal(after.turn, 0);
    assert.equal(after.players[1].board.shots.length, 1);
  });

  it('rejects shots before an opponent joins, naming the waiting state', () => {
    const waiting = createGame('g', viewer('Ana'), seeded(1));
    assert.throws(() => takeShot(waiting, 'Ana', at(0, 0)), errorWithStatus(409, /Waiting/));
  });

  it('rejects shots after the game is over, even from spectators', () => {
    let game = takeShot(duel(), 'Ana', at(0, 0));
    game = takeShot(game, 'Ben', at(5, 5));
    game = takeShot(game, 'Ana', at(0, 1));
    assert.throws(() => takeShot(game, 'Ben', at(5, 6)), errorWithStatus(409, /over/));
    assert.throws(() => takeShot(game, 'Cy', at(5, 6)), errorWithStatus(409, /over/));
  });
});
