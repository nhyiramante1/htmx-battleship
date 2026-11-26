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

// Takes one shot for `shooter`: checks the game status, the seat, and the turn,
// records the shot on the defender's board, then passes the turn or ends the game.
export const takeShot = (game: Game, shooter: string, target: Coord): Game => {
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
