# HTMX Battleship

## Code tour

Run the app with two players and a spectator, then explain how it works in your own words, with AI help.

### 1. One click, from start to finish

Trace one click from the cell button, to the server's response, to the other players' browsers over SSE. Label each step as running on the **server** or in the **browser**.

<!-- Your answer here. -->

### 2. Where the hidden ship positions stay private

Explain where the hidden ship positions are kept private, and why the browser for one player can never receive another player's ship locations.

<!-- Your answer here. -->

### 3. Five places that were hard to understand

For each of the 5 places, write your plain-English explanation, how you confirmed that your explanation is correct (you ran the code, you changed the code and watched what broke, or you read the documentation), and anything the AI got wrong, oversimplified, or over-complicated.

#### Place 1: <name>

- **Explanation:**
- **How I confirmed it:**
- **What the AI got wrong, oversimplified, or over-complicated:**

#### Place 2: <name>

- **Explanation:**
- **How I confirmed it:**
- **What the AI got wrong, oversimplified, or over-complicated:**

#### Place 3: <name>

- **Explanation:**
- **How I confirmed it:**
- **What the AI got wrong, oversimplified, or over-complicated:**

#### Place 4: <name>

- **Explanation:**
- **How I confirmed it:**
- **What the AI got wrong, oversimplified, or over-complicated:**

#### Place 5: <name>

- **Explanation:**
- **How I confirmed it:**
- **What the AI got wrong, oversimplified, or over-complicated:**

## Refactoring

Add one entry per change. Each change also gets its own commit, so that your commit history describes each improvement.

### Change 1: Names that say what each function does

- **What I didn't like:** `fire` and `fireAt` differ by two letters but work at different levels: one records a shot on a board, the other runs a whole turn of the game. `isOver` takes a board even though "over" is a game status. `respond` and `announce` in the game routes could describe almost any handler. `safeNext` only makes sense if you already know about the `?next=` query parameter. In `views.ts`, `statusLabel` and `statusText` have nearly the same name but one is for a lobby row and the other is for the game panel.
- **What I asked the AI to do:** Review the naming across the whole repository and propose one consolidated set of renames, each with a reason, for my approval before editing anything. I asked it to avoid renaming things that were already clear.
- **How the AI responded (what it changed, fixed, etc.):** It proposed eight renames, held some back, and argued for leaving others alone. I approved the list with two changes: `takeShot` instead of its suggested `playTurn`, because it describes the action more specifically, and `gameStatusText` instead of `turnStatusText`. For the second one I asked it to check the implementation first. It confirmed the function also writes the text for waiting and finished games, so a turn-only name would have been misleading. The final renames:

  | Before | After | Where |
  | --- | --- | --- |
  | `fire` | `recordShot` | `game.ts` |
  | `fireAt` (parameter `name`) | `takeShot` (parameter `shooter`) | `game.ts` |
  | `isOver` | `allShipsSunk` | `game.ts` |
  | `respond` | `sendActionResult` | `routes/games.ts` |
  | `announce` | `broadcastGameUpdate` | `routes/games.ts` |
  | `safeNext` | `safeRedirectPath` | `identity.ts` |
  | `statusLabel` | `lobbyStatusLabel` | `views.ts` |
  | `statusText` | `gameStatusText` | `views.ts` |

  It held back `viewerOf`, `setViewer` and `gameIdOf`, because the planned identity and typed-middleware changes will rewrite or remove them, and renaming them now would mean changing them twice. It recommended keeping `seatOf`, because "seat" is used consistently through the code (`seat`, `defenderSeat`, `game.turn`). It pointed out that the real problem there is the magic `-1` for a spectator, which I chose to leave for now. It also kept the `cell--fireable` CSS class, because the stylesheet and the e2e tests depend on it. It added a short comment on `recordShot` and `takeShot` saying which level each one works at. It left the local `fire` helper in `app.test.ts` alone, since that helper sends HTTP requests and is not the renamed function. It made three commits (game rules, route helpers, views), and before each one it ran `npm run typecheck`, `npm test` (209 of 209 passed) and `npm run test:e2e` (8 of 8 passed). No behavior changed.

### Change 2: Split game.ts into types, board, and rules

- **What I didn't like:** `game.ts` was 333 lines doing three jobs: it defined the data shapes, handled one player's grid (placing ships, recording shots, hiding ships from other viewers), and ran the two-player match (seats, turns, winning). Anyone looking for turn logic had to scroll past ship placement, and nothing in the file structure showed that the board code never needs to know about players or turns.
- **What I asked the AI to do:** Propose a module structure that separates responsibilities in `game.ts` and `views.ts` without adding folders for their own sake, then carry out the `game.ts` part as a pure move, so the diff shows no logic changes. I also asked it to make sure the updated test command finds both root-level and nested tests on Windows, and to prove that no tests were silently dropped.
- **How the AI responded (what it changed, fixed, etc.):** It split the file into `src/game/types.ts` (interfaces, types, `GameError`), `src/game/board.ts` (`BOARD_SIZE`, `FLEET`, coordinate helpers, `placeShips`, `newBoard`, `isSunk`, `allShipsSunk`, `recordShot`, `viewBoard`) and `src/game/rules.ts` (`createGame`, `seatOf`, `joinGame`, `takeShot`). The dependency now only goes one way: `rules.ts` uses `board.ts`, and `board.ts` knows nothing about players or turns. It kept the coordinate helpers inside `board.ts` instead of a separate file, since they are about 20 lines and only grids use them, and it did not add an `index.ts` that re-exports everything, so every import names the module it really depends on. I agreed with both. To check that the move was pure, it compared every non-blank line of the old file against the three new ones. The only differences were imports and header comments, plus one formatting slip from Change 1 (`takeShot =(` was missing a space), which the move fixed. The old header called the module "pure" with "no I/O", which was not accurate, because `createGame` calls `Date.now()` and ship placement defaults to `Math.random`. The new headers only claim "no HTTP and no mutation of inputs", which is true, and I changed the README row from "Pure rules module" to "Rules separate from HTTP" for the same reason. The tests moved with the code: `game.test.ts` became `src/game/board.test.ts` (12 suites) and `src/game/rules.test.ts` (3 suites), and the shared `errorWithStatus` helper moved into `testutil.ts` instead of being copied into both files. The `test` script had to change from `src/*.test.ts` to `"src/**/*.test.ts"`, or the moved tests would have stopped running. The quotes matter: in a POSIX shell such as Git Bash, an unquoted `src/**/*.test.ts` expanded to only the two nested files, which would have silently dropped all seven root-level test files. Quoted, Node expands the pattern itself the same way on every platform. To prove nothing was dropped, it saved the full list of test names before the change and compared it with the list after: 209 before, 209 after, no differences. Typecheck was clean and e2e passed 8 of 8.

### Change 3: Pull the shot checks out of takeShot

- **What I didn't like:** `takeShot` opened with four guard checks (game still waiting, game over, spectator, not your turn) before it got to its real job of recording the shot and passing the turn. The checks and the game update were mixed together in one long function.
- **What I asked the AI to do:** Investigate extracting the validation into a focused helper that `takeShot` calls. The AI suggested the name `assertCanShoot`. I chose `requireShooterSeat` instead, because the function does two things: it validates the action and returns the shooter's seat, which `takeShot` needs next. I asked for it to stay private (not exported).
- **How the AI responded (what it changed, fixed, etc.):** It moved the four checks, unchanged and in the same order, into `requireShooterSeat` in `src/game/rules.ts`. `takeShot` now starts with `const seat = requireShooterSeat(game, shooter);` and reads as: check, record the shot, pass the turn or end the game. The helper's comment lists each error with its status code, and notes that the order matters, because a spectator in a finished game is told the game is over, not that spectators cannot fire. Keeping the helper private means it has no tests of its own, so the AI checked that the existing `takeShot` tests really protect it by running two experiments. First it deleted the turn check: 2 tests failed (`enforces turn order, spectators, and waiting state` and `rejects the wrong player, a spectator, and a second shot in a row`). Then it moved the "game over" check after the spectator check: 1 test failed (`rejects shots after the game is over, even from spectators`), which confirmed that the comment about order is true. Both experiments were reverted before committing. Typecheck was clean, `npm test` passed 209 of 209, and e2e passed 8 of 8.

### Change 4: Split views.ts so each route file has a matching view file

- **What I didn't like:** `views.ts` was 325 lines holding every page and fragment in the app: the shared page shell, the name picker, the lobby, the game boards and panel, and the error pages. To change how a game looks I had to work in the same file as the lobby and the name form, and nothing connected a view to the route that serves it. `html.ts` sat at the top level even though only the views use it.
- **What I asked the AI to do:** Split `views.ts` along the same lines as `src/routes/`, keeping the name picker in its own file even though it is small, so the pairing between routes and views stays consistent. Do it as a pure move, update every file path in the README, and again prove that no tests were dropped.
- **How the AI responded (what it changed, fixed, etc.):** It created `src/views/layout.ts` (`HTMX_CONFIG`, `layoutPage`, `notFoundPage`, `errorPage`), `src/views/identity.ts` (`namePage`), `src/views/lobby.ts` (lobby page and list) and `src/views/games.ts` (cells, boards, `gameStatusText`, `gamePanel`, `gamePage`). Now `routes/identity.ts`, `routes/lobby.ts` and `routes/games.ts` each import from the view file with the same name, and `app.ts` imports the error pages from `layout.ts`. It cut the file along the section markers (`// ---------- lobby ----------` and so on) that were already in `views.ts`. It moved `html.ts` and its tests into `src/views/` with `git mv`, so Git records them as renames and their history follows them. The line-by-line comparison of the old file against the four new ones showed only import lines, header comments, and the removed section markers as differences. It kept `views.test.ts` as one file (moved to `src/views/views.test.ts`) instead of splitting it to match. Its reasons: the tests share three game fixtures (`waiting`, `playing`, `finished`) and a `count` helper, and the "no inline styles anywhere" test checks every page at once. Splitting would have meant copying the fixtures or adding another helper module just for tests, which is the kind of fragmentation I asked to avoid. Typecheck was clean, `npm test` passed 209 of 209, the list of test names was identical to the list saved before Change 2, and e2e passed 8 of 8.
