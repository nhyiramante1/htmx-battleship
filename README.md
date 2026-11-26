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

### Change 5: Pass the checked viewer and game into handlers instead of casting

- **What I didn't like:** The app code had five type assertions, all `viewerOf(req) as string` (three in `routes/games.ts`, two in `routes/lobby.ts`). They were there because `requireName` ran as separate middleware: TypeScript cannot see that an earlier middleware already rejected a missing name, so each handler read the cookie again and told the compiler to trust it. If someone removed `requireName` from a route, the cast would still compile and `viewer` could be `null` at runtime. The "find the game or call `next()`" block was also repeated in all four game routes.
- **What I asked the AI to do:** Investigate Express middleware and typed request or response state, including `router.param`, to remove the casts and the repeated lookups. I asked for real type safety, not swapping explicit assertions for assumptions TypeScript cannot check, and for no overengineering. Existing authorization, redirect and error behavior had to stay the same, including the order of the name and game checks and the SSE endpoints.
- **How the AI responded (what it changed, fixed, etc.):** It first looked at the approach I had expected, `router.param('id', ...)` loading the game once into `res.locals`, and recommended against it for two reasons it backed with evidence:
  1. **Types.** In Express 5's type definitions (`@types/express` 5.0.6), `res.locals` is `Record<string, any>`, so `res.locals.game` is `any`. That is less safe than the cast: even a misspelled `res.locals.gaem` compiles. The usual fix is to declare `Express.Locals { game: Game; viewer: string }` globally, but that tells TypeScript every handler in the app has a game and a viewer, including `/`, `/name` and the SSE routes, where that is false. That only moves the assertion somewhere less visible.
  2. **Behavior.** It ran a small Express app with a `router.param` callback, a guard middleware, and a handler on one route, and recorded the order they ran in: `param -> requireName -> handler`. Param callbacks run before the route's own middleware. So a `router.param` that answered 404 for an unknown game would have done so before the name check, and a visitor with no name opening an unknown game URL would have seen a 404 instead of being sent to the name page. No existing test covered that case, so the change would have slipped through.

  Instead it used two small higher-order functions that pass checked values in as arguments. `withViewer(handler)` in `identity.ts` replaces `requireName`. It reads the name, redirects to `/?next=...` when there is none (the same code as before), and otherwise calls `handler(req, res, viewer, next)`. After `if (viewer === null) return;`, TypeScript narrows `viewer` to `string` by itself, so the compiler checks the whole chain and nothing is asserted. `withViewerAndGame(handler)` in `routes/games.ts` builds on `withViewer`: it checks the name first, then looks up the game (unknown id: `next()` to the 404 page), then calls `handler(req, res, game, viewer)`. The three game page routes and the two lobby page routes now use these wrappers. All five casts and the `gameIdOf` helper are gone, and the game lookup is written once, in `findGame`. The two SSE routes are deliberately not wrapped, because an `EventSource` cannot follow a redirect to a form. They keep their own order (game first with 404, then name with 401), and they already narrowed `viewer` without a cast. Nothing is stored on `req` or `res.locals`, and no global types were changed. To confirm the compiler really enforces this, it temporarily deleted the `if (viewer === null)` check in `withViewer`, and `tsc` failed with `Argument of type 'string | null' is not assignable to parameter of type 'string'`. The check was restored before committing. Tests: the two `requireName` unit tests became `withViewer` tests (the handler gets the cleaned name, `"Ana Lee"` from a cookie of `" Ana  Lee "`, plus the same `next`; with no name it redirects and the handler never runs). One new integration test checks that `GET`, `join` and `fire` on an unknown game without a name all redirect to the name page, which locks in the order that `router.param` would have broken. Typecheck was clean, `npm test` passed 210 of 210, e2e passed 8 of 8, and comparing test names with the saved list showed only those five expected differences (two removed, three added).

### Change 6: Opaque session cookie instead of a name cookie

- **What I didn't like:** A player's identity was a plain `player=<name>` cookie that the server trusted completely. A request with only the header `Cookie: player=Alice` got Alice's real ship positions, which we confirmed with `curl` against a running server while exploring the code. Worse, nobody even needs to edit a cookie: anyone can type "Alice" into the name form and become Alice, because the display name *is* the identity. Two people who choose the same name share one seat.
- **What I asked the AI to do:** Compare server-side session ids with signed cookies, and evaluate replacing the hand-written cookie parser with `cookie-parser`, then fix the identity problem without unnecessary complexity.
- **How the AI responded (what it changed, fixed, etc.):** It pointed out that signed cookies (for example `cookie-parser` with a secret) do not fix this: signing proves the server issued a cookie, not that a name belongs to one person, and an attacker can get a validly signed "Alice" cookie by typing "Alice" in the form. It then proposed three options. Its recommendation was a random session id with each name claimable by only one session. I rejected that one: if Alice renames herself to Sarah, "Alice" becomes free, and a new session claiming "Alice" would inherit her seat, because seats would still be matched by name. Any design that keys seats on names needs rules about who owns a name. We agreed instead on separating player identity from display names, done in two steps. This change is the first step.
  - **What changed:** The cookie is now `session=<id>`, where the id comes from Node's built-in `crypto.randomUUID()`. The server keeps a `Map` from session id to display name in `identity.ts`, so a session id the server never issued finds nothing and is treated as no name. Choosing a new name keeps the same session id and only changes the name. The cookie is `httpOnly` (page scripts cannot read it, since it works like a password), `SameSite=Lax`, and site-wide. No new dependency.
  - **Cookie parsing, evaluated and kept:** `cookie-parser` would add a dependency and a middleware to parse the one cookie the app now reads, a random UUID, which the existing 16-line, tested `parseCookies` already handles. Its main extra feature, signing, adds nothing here, because a random UUID cannot be guessed. In Express 5's types, `req.cookies` is `any`. The AI first counted that as a reason against it, but I pointed out that `any` can be narrowed with a runtime check such as `typeof req.cookies.session === 'string'`, so the typing alone is not decisive. The `cookie` package is already installed (Express depends on it, version 0.7.2), but using it directly would mean adding it and `@types/cookie` as direct dependencies, since 0.7.2 ships no types, to replace 16 tested lines. I kept `parseCookies`.
  - **Limit of this step:** seats are still matched by name, so a second session that chooses the name "Alice" still gets Alice's seat. Change 7 fixes that.
  - **Tests:** The cookie holds a random UUID, not the name, and is `HttpOnly`. A forged `player=Alice` cookie and an unknown session id are both treated as no name. Each new visitor gets a different id. Renaming keeps the same session id. An id the server never issued is replaced, not adopted. The `app.test.ts` helper now signs in through `POST /name` like a browser does, instead of writing the cookie by hand. I also asked for proof that session ids never appear in rendered HTML or SSE messages, since they act as credentials. A new test plays part of a game with two players and a spectator and collects the name page, the lobby, all three game pages, the 404 page, the HTMX and plain responses to shots (including an error), and every lobby and game SSE event. It then checks that none of those three session ids appears anywhere. To show the test can actually catch a leak, the AI temporarily made the stored name include the session id, so the id would show up wherever the name is displayed. The test failed with "a session id leaked into a response". The change was reverted before committing.
  - **Checks:** Typecheck was clean, `npm test` passed 217 of 217, and e2e passed 8 of 8 unchanged, since the browser tests already sign in through the real form.

### Change 7: Seats belong to player ids, not display names

- **What I didn't like:** After Change 6 the cookie could no longer be forged, but seats were still matched by display name. Anyone who chose the name "Ana" got Ana's seat and her ship positions, and if Ana renamed herself to Sarah she lost her own seat.
- **What I asked the AI to do:** Separate player identity from display names with a minimal design: a unique player id per session from `crypto.randomUUID()`, stored in the game state and used for seats, with no new dependencies and no extras. Renaming should keep a player's seat, and existing games should keep the name the player had when they joined (a snapshot) instead of updating it live. I was not sure whether this was overengineering, so I asked the AI to size it first.
- **How the AI responded (what it changed, fixed, etc.):** It sized the change by counting call sites before proposing it. Keeping `seatOf(game, id)` and `takeShot(game, shooterId, target)` taking a `string` (now an id instead of a name) meant the 35 `takeShot` calls and 16 `gamePanel` calls in the tests did not need to change. It listed what to leave out so the change stays minimal: no session expiry, no session library, no passwords, and no pushing renames into existing games. For snapshot versus live names, it pointed out that `game.message` already stores names as text ("Ana fired at E5: hit!"), so live names would still leave old names in the messages. Live names would also mean either updating every game on a rename or having the views read the session map, which couples layers.
  - **Tests first:** It wrote the two regression tests before changing any code and ran them against Change 6. Both failed for exactly the expected reasons: a second session named "Ana" saw all 17 of Ana's ship cells, and Ana lost her seat (0 ship cells) after renaming to Sarah.
  - **What changed:** `game/types.ts` has a `Viewer` (`id` and `name`), and `Player` extends it, with a comment that `name` is a snapshot. The session map now stores a `Viewer`, and the player id is a *separate* random UUID, not the session id. So the credential stays in the cookie and never enters game state, and a player id that leaked would not let anyone sign in. Renaming keeps both the session id and the player id. `createGame` and `joinGame` take a `Viewer`. `seatOf` matches `player.id`. `takeShot` takes the shooter's id and reads their display name from their seat for the message and the winner. `gamePanel` and `lobbyList` take the viewer's id, while `gamePage` and `lobbyPage` take the `Viewer`, because the header shows the current name. The SSE hub carries the player id, with a comment saying it is never the session id.
  - **A mistake it caught and fixed:** while editing `setViewer`, it wrote `existingId as string`, a type assertion, which is exactly what Change 5 removed. It rewrote the line so TypeScript narrows the type itself. A final search of the app code found zero type assertions.
  - **Tests:** Beyond the two regression tests, new unit tests check that seats are matched by id and not by name (the name `"Ana"` passed as an id finds no seat), that two players both named "Bob" can play each other, that messages and the winner use the display name and not the id, that renaming keeps the player id, and that the player id is not the session id. The old test "seats players by name" was replaced, because that behavior was the bug. The session-id leak test from Change 6 still passes with player ids in the game state.
  - **Checks:** Typecheck was clean, `npm test` passed 222 of 222, e2e passed 8 of 8, and the test-name comparison with Change 6 showed only the intended differences (two replaced, seven added).
