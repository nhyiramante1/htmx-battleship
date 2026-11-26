import { allShipsSunk, coordLabel, newBoard, recordShot } from './board.js';
import { GameError, type Coord, type Game, type Rng } from './types.js';

// The two-player match: creating a game, who sits in which seat, whose turn it
// is, and who won. Board details are delegated to board.ts. No HTTP and no
// mutation of inputs: every function returns a new game.

export const createGame = (id: string, creator: string, rng: Rng = Math.random): Game => {
  return {
    id,
    creator,
    players: [
      {
        name: creator,
        board: newBoard(rng),
      },
    ],
    turn: 0,
    status: 'waiting',
    winner: null,
    version: 1,
    message: `${creator} created the game.`,
    createdAt: Date.now(),
  };
};

// Index of the named player in `game.players`, or -1 for a spectator.
export const seatOf = (game: Game, name: string | null): number => {
  if (name === null) {
    return -1;
  }
  return game.players.findIndex((player) => player.name === name);
};

export const joinGame = (game: Game, name: string, rng: Rng = Math.random): Game => {
  if (seatOf(game, name) !== -1) {
    return game;
  }
  if (game.status !== 'waiting' || game.players.length >= 2) {
    throw new GameError(409, 'This game already has two players.');
  }
  return {
    ...game,
    players: [
      ...game.players,
      {
        name,
        board: newBoard(rng),
      },
    ],
    status: 'playing',
    turn: 0,
    version: game.version + 1,
    message: `${name} joined. ${game.players[0].name} fires first.`,
  };
};

// Checks that `shooter` may fire right now and returns their seat. Throws a
// GameError if the game has not started or is over (409), if `shooter` is a
// spectator (403), or if it is the other player's turn (409). The order matters:
// a spectator in a finished game is told the game is over.
const requireShooterSeat = (game: Game, shooter: string): number => {
  if (game.status === 'waiting') {
    throw new GameError(409, 'Waiting for an opponent to join.');
  }
  if (game.status === 'over') {
    throw new GameError(409, 'The game is over.');
  }
  const seat = seatOf(game, shooter);
  if (seat === -1) {
    throw new GameError(403, 'Spectators cannot fire.');
  }
  if (seat !== game.turn) {
    throw new GameError(409, 'It is not your turn.');
  }
  return seat;
};

// Takes one shot for `shooter`: records it on the defender's board, then passes
// the turn or ends the game.
export const takeShot = (game: Game, shooter: string, target: Coord): Game => {
  const seat = requireShooterSeat(game, shooter);
  const defenderSeat = 1 - seat;
  const { board, result } = recordShot(game.players[defenderSeat].board, target);
  const players = game.players.map((player, index) => {
    if (index === defenderSeat) {
      return {
        ...player,
        board,
      };
    }
    return player;
  });

  const where = coordLabel(target);
  let message = `${shooter} fired at ${where}: miss.`;
  if (result.outcome === 'hit') {
    message = `${shooter} fired at ${where}: hit!`;
  } else if (result.outcome === 'sunk') {
    message = `${shooter} fired at ${where} and sunk the ${result.shipName}!`;
  }

  if (allShipsSunk(board)) {
    return {
      ...game,
      players,
      status: 'over',
      winner: shooter,
      version: game.version + 1,
      message: `${message} ${shooter} wins!`,
    };
  }
  return {
    ...game,
    players,
    turn: defenderSeat,
    version: game.version + 1,
    message,
  };
};
