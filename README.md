# HTMX Battleship

## Code tour

Run the app with two players and a spectator, then explain how it works in your own words, with AI help.

### 1. One click, from start to finish

Trace one click from the cell button, to the server's response, to the other players' browsers over SSE. Label each step as running on the **server** or in the **browser**.

1. Browser: Alice clicks a cell on her opponent's board. The cell is a button inside a form. HTMX intercepts the form submission and sends a POST request to `/games/:id/fire` containing the coordinates of the selected cell.
2. Server: Express receives the request through the application configured in `app.ts`. The body-parsing middleware processes the submitted form data, and Express passes the request to the matching handler in `routes/games.ts`.
3. Server: The handler wrapper retrieves and checks the viewer first, then retrieves the game. The handler uses `parseCell()` to convert the submitted cell value into row and column coordinates.
4. Server: The handler calls `takeShot()` in `game/rules.ts`. This function uses `requireShooterSeat()` to check whether the player is allowed to fire, including whether the game is active and whether it is the player's turn.
5. Server: `takeShot()` calls `recordShot()` in `game/board.ts`. This function processes the shot and returns an updated board and a result indicating whether the shot was a miss, hit or sunk ship.
6. Server: `takeShot()` uses this result to construct an updated game object, including the updated players, game message, version, and either the next turn or the winner.
7. Server: Back in the route handler, `saveGame()` saves the updated game in the shared store. The handler then calls `broadcastGameUpdate()` to notify connected browsers through SSE.
8. Server: The SSE hub in `hub.ts` generates HTML separately for each connected viewer using the updated game state. This is important because different players should see different ship positions.
9. Server: The route handler also calls `sendActionResult()`, which returns the updated game panel as HTML to Alice's HTMX request. Without JavaScript, a normal successful form submission instead receives a 303 redirect.
10. Browser: HTMX inserts the returned HTML into Alice's game panel. The other connected browsers receive their own updated HTML through their existing SSE connections, and the HTMX SSE extension updates their panels without requiring a page reload.

Alice also receives an SSE update because she is subscribed to the game. All communication happens through the server rather than directly between browsers.

### 2. Where the hidden ship positions stay private

Explain where the hidden ship positions are kept private, and why the browser for one player can never receive another player's ship locations.

The complete game state is stored on the server in a Map in `store.ts`. Each player has a board containing their ship positions and the shots that have been fired at their board.

The `viewBoard()` function in `game/board.ts` takes a board and a Boolean called `revealShips`. It creates a grid initially filled with water and then determines which cells should appear as ships, hits, misses or sunk ships.

When `revealShips` is false, unhit ship cells remain water. This means the opponent's hidden ship positions are filtered out on the server before the HTML is generated. They are not simply hidden using CSS or JavaScript in the browser.

The rendering functions determine which board belongs to the current viewer using `seatOf()`. The SSE hub also renders updates separately for each connected viewer rather than sending the same HTML to everybody.

However, I discovered a weakness in the original implementation. The application identified players by their display names, which were stored in an unsigned cookie. Someone could change their cookie or choose another player's name and gain access to that player's ships.

I addressed this by separating player identity from display names. The browser now stores a randomly generated session ID in an HttpOnly cookie, and the server maps that session to a viewer with a separate player ID. The `seatOf()` function now compares player IDs rather than names.

This means two players can have the same display name without sharing a seat. Renaming also does not transfer ownership of an existing seat.

My coding agent verified this by writing regression tests that failed before the identity fix and passed afterward. It also added a test checking that session credentials do not appear in rendered pages or SSE events.

The combination of server-side identity verification and per-viewer board rendering prevents another player from obtaining hidden ship positions through the normal application interfaces.

### 3. Five places that were hard to understand

For each of the 5 places, write your plain-English explanation, how you confirmed that your explanation is correct (you ran the code, you changed the code and watched what broke, or you read the documentation), and anything the AI got wrong, oversimplified, or over-complicated.

#### Place 1: The `html` tagged template (`src/views/html.ts`)

**Explanation:** I initially did not understand the difference between a regular template literal and a tagged template literal. I learned that `html` is a function, not a special JavaScript keyword. JavaScript passes the fixed strings and interpolated values separately to this function. This allows the function to escape potentially unsafe values while preserving the intended HTML markup.

I was also initially confused about when this function runs. Since the application uses server-side rendering, it runs both when generating a complete page and when generating HTML fragments for HTMX and SSE updates.

**How I confirmed it:** My coding agent ran a temporary script that imported `html` from `src/views/html.ts` and printed the results. A small test tag showed what JavaScript passes to a tag: for `<p>Hello ${name}!</p>` it received the strings `["<p>Hello ", "!</p>"]` and, separately, the values `["<img src=x onerror=alert(1)>"]`. With a plain template literal, that value came out as working markup: `<p><img src=x onerror=alert(1)></p>`. With the `html` tag it was escaped: `<p>&lt;img src=x onerror=alert(1)&gt;</p>`. A nested value built with `html` (a `SafeHtml`) was kept as markup, while a plain string next to it was escaped: interpolating `` html`<b>${'Ana & Ben'}</b>` `` and the string `'<b>Cy</b>'` gave `<p><b>Ana &amp; Ben</b> vs &lt;b&gt;Cy&lt;/b&gt;</p>`. The `&` inside the nested template was escaped when that inner template was built. In an array, a raw string item was escaped and a `SafeHtml` item was kept, and `null` and `false` rendered as nothing. The script was temporary and changed no application code.

**What the AI got wrong, oversimplified, or over-complicated:** The AI initially explained escaping without sufficiently explaining why the application needed to generate HTML dynamically. Understanding that the application constructs pages from TypeScript functions rather than serving a prewritten HTML page helped me understand why the tagged template was necessary.

#### Place 2: The error-handling middleware `onError` (`src/app.ts`)

**Explanation:** I was initially confused by the syntax of the `onError` function in `app.ts`. I thought `ErrorRequestHandler` described the return type, but it actually describes the entire function's type. TypeScript uses contextual typing to infer the types of its parameters.

I also learned that Express identifies error-handling middleware by its four parameters. This explains why `_next` is included even though the function does not use it.

**How I confirmed it:** My coding agent triggered an error by posting a form body larger than the default 100 kB limit of `express.urlencoded`, so the body parser passes an error down the middleware chain. With the original four parameters, the response was a 500 with the app's own "Something went wrong" page from `errorPage()`. It then temporarily removed `_next`. The same request returned a 413 with Express's built-in error page instead, showing `PayloadTooLargeError: request entity too large` and a stack trace. Express no longer treated `onError` as an error handler and skipped it. `npx tsc --noEmit` still passed with three parameters, so TypeScript does not catch this mistake: the `ErrorRequestHandler` type accepts a function with fewer parameters. After `_next` was restored, the same request returned a 500 with the app's error page again.

**What the AI got wrong, oversimplified, or over-complicated:** No factual mistake was identified in the AI's explanation of this particular function.

#### Place 3: `as string` casts and `withViewer` (`src/identity.ts`, `src/routes/games.ts`)

**Explanation:** The original route handlers used `viewerOf(req) as string` because TypeScript could not determine whether separate middleware had already checked that the viewer existed.

We replaced this pattern with higher-order functions that check the viewer and pass the validated value directly to the route handler. TypeScript can now narrow the type naturally instead of relying on an assertion.

**How I confirmed it:** My coding agent temporarily removed the null check inside `withViewer`. TypeScript rejected the code because the value could be either a string or null. Restoring the check allowed typechecking to pass. This demonstrated that the compiler was enforcing the check.

**What the AI got wrong, oversimplified, or over-complicated:** The AI initially recommended using `router.param` and `res.locals`. Further investigation showed that the proposed global declaration of locals would make assumptions about properties that were not available in every handler. An experiment also demonstrated that `router.param` would run before the route's identity middleware, changing the existing redirect behavior. We chose typed function wrappers instead.

#### Place 4: `fire` and `fireAt`, now `recordShot`, `takeShot` and `requireShooterSeat` (`src/game/`)

**Explanation:** I initially found the distinction between `fire` and `fireAt` confusing. I learned that one processes a shot against an individual board, while the other handles the rules of the entire match.

We renamed these functions to `recordShot` and `takeShot`. We also extracted the validation checks into a private helper called `requireShooterSeat`, making the responsibilities of `takeShot` clearer.

**How I confirmed it:** My coding agent temporarily removed the turn validation check, causing two tests to fail. It also changed the order of the game-over and spectator checks, which caused another test to fail. Both experiments were reverted, and the tests passed again.

This confirmed that the validation checks are necessary and that their order can affect observable behavior.

**What the AI got wrong, oversimplified, or over-complicated:** The original AI-generated code described the game rules as pure. However, game creation uses `Date.now()`, and ship placement uses `Math.random()` by default. Although the functions avoid mutating their inputs, they are not all deterministic. We corrected the description during modularization.

#### Place 5: Cookies and player identity (`src/identity.ts`)

**Explanation:** I initially needed to understand how the server remembered a player between HTTP requests. I learned that the browser stores a cookie and automatically sends it with subsequent requests.

The original implementation used the player's display name as their identity. This meant that another person could change their cookie or simply choose the same name and gain access to that player's seat.

We separated display names, player IDs and session credentials. The server now uses a session lookup to identify the viewer, and game seats are matched using player IDs.

**How I confirmed it:** My coding agent wrote regression tests before implementing the player ID changes. These demonstrated that a second session with the same name could see another player's ships and that renaming caused a player to lose their seat. Both tests passed after the fix.

The agent also tested whether session credentials appeared in HTML or SSE updates. Deliberately including the session ID in a displayed name caused the credential-leak test to fail, confirming that the test could detect the problem.

**What the AI got wrong, oversimplified, or over-complicated:** The AI initially proposed signed name cookies as a possible solution. This would prevent cookie modification but would not stop someone from choosing another player's name. My coding agent subsequently proposed unique names backed by sessions, but that also had a weakness: releasing a name after renaming could allow another person to inherit the original seat. Separating player IDs from display names solved the underlying problem.

## State management

| State | Where it lives | Classification |
|---|---|---|
| Games, ships, shots, turns and winners | Map in `store.ts` | Shared server state |
| Active SSE connections | Connection collections in `hub.ts` | Shared server state |
| Player identities and display names | Session map in `identity.ts` | Server state |
| Session credential | HttpOnly browser cookie | Client-held session state |
| Game ID and redirect destination | URL path and query parameters | URL state |
| Viewer-specific board representation | Calculated by `viewBoard()` and the rendering functions | Derived state |
| Current rendered HTML and SSE connection | Browser DOM and HTMX | Local browser state |

**Game state:** I decided to retain the existing Map because it provides a simple way to retrieve and update games. A database would introduce additional complexity that is unnecessary for the current application. Games are lost when the server restarts, which is an accepted limitation.

**Connection state:** SSE connections are managed on the server. This allows the server to notify connected players when shared game state changes.

**Derived state:** Instead of maintaining separate stored boards for different viewers, the application calculates what each viewer should see from the authoritative game state. This avoids duplicating information and having to keep multiple representations synchronized.

**Identity state:** This was the area that needed the most improvement. Originally, identity was represented by a display name stored in an unsigned browser cookie. I replaced this approach with server-side sessions and separate player IDs. Display names are no longer used to determine seat ownership.

I chose to preserve names as snapshots within existing games rather than synchronize name changes across every game. This keeps identity independent of display names without adding unnecessary synchronization logic.

Overall, I retained the existing state structures where they were sufficient and changed identity management where the original structure caused actual correctness and privacy problems.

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

### Change 8: Live player names in the game header

- **What I didn't like:** The line under the game title that names the players ("Ana vs Ben · Lobby") was outside `#game-panel`. Every live update, whether an SSE `panel` event or the HTMX response to a shot, only replaces what is inside `#game-panel`, so that line never changed. When Ben joined, Ana's boards and status updated live, but her header still said only "Ana" until she reloaded the page. We first noticed this during a live run with three browsers.
- **What I asked the AI to do:** Fix the stale header with an HTMX partial update so the names update automatically when an opponent joins, without a page reload. Use the existing HTMX and SSE setup, keep it as simple as possible, keep the page working without JavaScript, and add an end-to-end regression test.
- **How the AI responded (what it changed, fixed, etc.):** It moved the names line into `gamePanel()` in `src/views/games.ts`, as `<p class="game-players">` at the top of the panel, and removed it from `gamePage()`. The panel is the fragment that the existing HTMX attributes already swap: `sse-connect` and `sse-swap="panel"` on `#game-panel` for live events, and `hx-post` with `hx-target="#game-panel"` for a player's own shots. So the names now arrive with every update, with no new SSE event, route, or JavaScript. It gave the line its own class instead of `muted`, because two existing e2e tests find the game message with `#game-panel .muted` and `.first()`, and a `muted` line at the top of the panel would have been picked up first. `public/styles.css` gives `.game-players` the same color as `.muted`, so the page looks the same. Without JavaScript nothing changes: the full page still renders the panel, and therefore the names, on every load.
  - **Test first:** It wrote the e2e test before changing the code and ran it against the old version. Ana creates a game, the test checks that her page shows only her name, Ben joins in a separate browser, and the test waits for "Ana... vs Ben..." on Ana's page while counting page navigations. On the old code it failed: the combined names never appeared within 5 seconds. After the change it passed with zero navigations. The test looks for the visible text, not the new class, so it checks the behavior rather than the implementation. Two unit tests check that `gamePanel()` includes the names, and that the full page renders them exactly once, inside `#game-panel`.
  - **Why HTMX here:** The project calls for interactive behavior, such as partial updates, built with HTMX attributes. Here the behavior comes entirely from HTMX's declarative attributes (`sse-connect`, `sse-swap`, `hx-post`, `hx-target`) and server-rendered fragments: the server decides what the region contains, and HTMX replaces just that region in every open browser. The fix was to put the dynamic content inside the region HTMX already swaps, not to add client-side code.
  - **Checks:** Typecheck was clean, `npm test` passed 224 of 224, and e2e passed 9 of 9, including the new test and the no-JavaScript flow.
