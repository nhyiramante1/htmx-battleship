# HTMX Battleship

Multiplayer Battleship, server-rendered with Express and TypeScript, using HTMX for partial updates and
server-sent events (SSE) for live play.

Built for a Web Development course taught by Prof. Victor Norman, Calvin University, Fall 2026.

The app itself was handed out: Prof. Victor Norman provided it as an AI-written starting point. My work was
reviewing and refactoring it: the code tour below, eight refactoring changes (clearer names, module splits,
checked handler types instead of casts, an opaque session cookie, seats matched by player id, live player names),
and keeping the unit, integration and browser tests passing through each change.

| Player 1 | Player 2 |
|---|---|
| ![Ana's view mid-game](docs/screenshot-player-1.png) | ![Ben's view mid-game](docs/screenshot-player-2.png) |

**Stack:** Node.js, Express, TypeScript, HTMX, server-sent events, Vitest, Playwright.

## Run it

```sh
npm install
npm start          # http://localhost:3000 (set PORT to change)
npm test           # unit and integration tests, including the SSE streams
npm run typecheck
npx playwright install chromium   # once, for the browser tests
npm run test:e2e
```

To play against yourself, open `http://localhost:3000` and `http://127.0.0.1:3000` (cookies are per host, so
these are two different players).

## Code tour

Run the app with two players and a spectator, then explain how it works in your own words, with AI help.

### 1. One click, from start to finish

Trace one click from the cell button, to the server's response, to the other players' browsers over SSE. Label each step as running on the **server** or in the **browser**.

1. Browser: Alice clicks a cell on her opponent's board. The cell is a button inside a form. HTMX intercepts the form submission and sends a POST request to `/games/:id/fire` containing the coordinates of the selected cell.
2. Server: Express receives the request through the application configured in `app.ts`. The body-parsing middleware reads the submitted form data, and Express passes the request to the matching handler in `routes/games.ts`.
3. Server: The handler wrapper checks the viewer first, then finds the game. The handler uses `parseCell()` to turn the submitted cell value into row and column coordinates.
4. Server: The handler calls `takeShot()` in `game/rules.ts`. This function uses `requireShooterSeat()` to check whether the player is allowed to fire, including whether the game is active and whether it is the player's turn.
5. Server: `takeShot()` calls `recordShot()` in `game/board.ts`. This function records the shot and returns an updated board and a result saying whether the shot was a miss, a hit or a sunk ship.
6. Server: `takeShot()` uses this result to build an updated game object, with the updated players, game message, version, and either the next turn or the winner.
7. Server: Back in the route handler, `saveGame()` saves the updated game in the shared store. The handler then calls `broadcastGameUpdate()` to notify connected browsers through SSE.
8. Server: The SSE hub in `hub.ts` generates HTML separately for each connected viewer from the updated game. This matters because different players should see different ship positions.
9. Server: The route handler also calls `sendActionResult()`, which returns the updated game panel as HTML to Alice's HTMX request. Without JavaScript, a normal successful form submission gets a 303 redirect instead.
10. Browser: HTMX puts the returned HTML into Alice's game panel. The other connected browsers receive their own updated HTML through their open SSE connections, and the HTMX SSE extension updates their panels without a page reload.

Alice also receives an SSE update because she is subscribed to the game. All communication goes through the server, never directly between browsers.

### 2. Where the hidden ship positions stay private

Explain where the hidden ship positions are kept private, and why the browser for one player can never receive another player's ship locations.

The whole game state is stored on the server in a Map in `store.ts`. Each player has a board holding their ship positions and the shots fired at their board.

The `viewBoard()` function in `game/board.ts` takes a board and a Boolean called `revealShips`. It starts with a grid of water and then decides which cells appear as ships, hits, misses or sunk ships. When `revealShips` is false, unhit ship cells stay water. So the opponent's ship positions are left out of the HTML that the server generates. They are not just hidden with CSS or JavaScript in the browser.

The rendering functions use `seatOf()` to decide which board belongs to the current viewer. The SSE hub also renders each update separately for each connected viewer instead of sending the same HTML to everybody.

However, I found a weakness in the original version. Players were identified by their display names, stored in an unsigned cookie. Someone could edit their cookie, or just choose another player's name, and see that player's ships.

I fixed this by separating player identity from display names. The browser now stores a random session ID in an HttpOnly cookie, and the server maps that session to a viewer with a separate player ID. `seatOf()` now compares player IDs instead of names. Two players can have the same display name without sharing a seat, and renaming does not hand an existing seat to someone else.

My coding agent checked this with regression tests that failed before the identity fix and passed after it. It also added a test checking that session IDs never appear in rendered pages or SSE events.

Together, the server-side session lookup and the per-viewer board rendering stop another player from getting hidden ship positions through the normal parts of the app.

### 3. Five places that were hard to understand

For each of the 5 places, write your plain-English explanation, how you confirmed that your explanation is correct (you ran the code, you changed the code and watched what broke, or you read the documentation), and anything the AI got wrong, oversimplified, or over-complicated.

#### Place 1: The `html` tagged template (`src/views/html.ts`)

**Explanation:** At first I did not understand the difference between a regular template literal and a tagged template literal. I learned that `html` is a function, not a special JavaScript keyword. JavaScript passes the fixed strings and the inserted values to this function separately. That lets the function escape unsafe values while keeping the intended HTML markup.

I was also confused about when this function runs. Because the app renders on the server, it runs both when building a full page and when building the HTML fragments sent for HTMX and SSE updates.

**How I confirmed it:** My coding agent ran a temporary script using the real `html` function. For `<p>Hello ${name}!</p>`, a test tag received the strings `["<p>Hello ", "!</p>"]` and, separately, the values `["<img src=x onerror=alert(1)>"]`. A plain template literal kept the `<img>` tag as real HTML, but the `html` tag escaped it to `&lt;img src=x onerror=alert(1)&gt;`. A nested `html` value (a `SafeHtml`) stayed HTML while a plain string next to it was escaped: `<p><b>Ana &amp; Ben</b> vs &lt;b&gt;Cy&lt;/b&gt;</p>`. No application code was changed.

**What the AI got wrong, oversimplified, or over-complicated:** The AI first explained escaping without really explaining why the app needs to build HTML at all. Understanding that the app builds its pages from TypeScript functions, instead of serving a prewritten HTML file, is what made the tagged template make sense to me.

#### Place 2: The error-handling middleware `onError` (`src/app.ts`)

**Explanation:** The syntax of `onError` in `app.ts` confused me. I thought `ErrorRequestHandler` described the return type, but it describes the type of the whole function. TypeScript then works out the parameter types from it (this is called contextual typing).

I also learned that Express recognizes error-handling middleware by its four parameters. That is why `_next` is there even though the function never uses it.

**How I confirmed it:** My coding agent caused an error on purpose by sending a form body bigger than the 100 kB limit of `express.urlencoded`. With the original four parameters, the app answered with a 500 and its own "Something went wrong" page. With `_next` temporarily removed, Express skipped `onError` and answered with its own default page instead: a 413 showing `PayloadTooLargeError` and a stack trace. `npx tsc --noEmit` still passed with three parameters, so TypeScript does not catch this mistake; only running the code shows it. The parameter was put back afterward.

**What the AI got wrong, oversimplified, or over-complicated:** No factual mistake was identified in the AI's explanation of this particular function.

#### Place 3: `as string` casts and `withViewer` (`src/identity.ts`, `src/routes/games.ts`)

**Explanation:** The original route handlers used `viewerOf(req) as string` because TypeScript could not tell that separate middleware had already checked that the viewer existed.

We replaced this with higher-order functions (functions that wrap a route handler) that check the viewer and pass the checked value straight to the handler. TypeScript can now narrow the type by itself instead of relying on a cast.

**How I confirmed it:** My coding agent temporarily removed the null check inside `withViewer`. TypeScript rejected the code because the value could be a string or null. Putting the check back made typechecking pass again. This showed that the compiler was enforcing the check.

**What the AI got wrong, oversimplified, or over-complicated:** The AI first recommended `router.param` and `res.locals`. Looking closer, its plan used a global type declaration claiming every handler had a game and a viewer, which is not true. An experiment also showed that `router.param` runs before the route's name check, which would have changed the existing redirect behavior. We used typed wrapper functions instead.

#### Place 4: `fire` and `fireAt`, now `recordShot`, `takeShot` and `requireShooterSeat` (`src/game/`)

**Explanation:** I found the difference between `fire` and `fireAt` confusing. I learned that one handles a shot against a single board, while the other handles the rules of the whole match.

We renamed them to `recordShot` and `takeShot`. We also moved the validation checks into a private helper called `requireShooterSeat`, which makes the job of `takeShot` clearer.

**How I confirmed it:** My coding agent temporarily removed the turn check, and two tests failed. It also swapped the order of the game-over and spectator checks, and another test failed. Both experiments were undone and the tests passed again. This showed that the checks are needed and that their order changes what the player sees.

**What the AI got wrong, oversimplified, or over-complicated:** The original AI-written code called the game rules "pure". But creating a game uses `Date.now()`, and ship placement uses `Math.random()` by default. The functions do not change their inputs, but they do not always give the same output. We fixed the description when we split the files.

#### Place 5: Cookies and player identity (`src/identity.ts`)

**Explanation:** I needed to understand how the server remembers a player between HTTP requests. I learned that the browser stores a cookie and automatically sends it with later requests to the same site.

The original version used the player's display name as their identity. So another person could edit their cookie, or just choose the same name, and take over that player's seat.

We separated display names, player IDs and session credentials. The server now looks up the session to identify the viewer, and game seats are matched by player ID.

**How I confirmed it:** My coding agent wrote regression tests before making the player ID changes. They showed that a second session with the same name could see another player's ships, and that renaming made a player lose their seat. Both tests passed after the fix.

The agent also tested whether session IDs appeared in HTML or SSE updates. Putting the session ID into a displayed name on purpose made that test fail, which showed the test could catch a leak.

**What the AI got wrong, oversimplified, or over-complicated:** The AI first suggested signed name cookies. Signing would let the server detect an edited cookie, but would not stop someone choosing another player's name. It then suggested unique names backed by sessions, but that also had a hole: after a rename, the old name becomes free, and whoever takes it would inherit the original seat. Separating player IDs from display names fixed the real problem.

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

**Game state:** I kept the existing Map because it is a simple way to find and update games. A database would add complexity this app does not need. Games are lost when the server restarts, which I accept as a limitation.

**Connection state:** SSE connections are kept on the server, so the server can tell connected players when a game changes.

**Derived state:** The app does not store a separate board for each viewer. It works out what each viewer should see from the one stored game. This avoids keeping several copies of the same information in sync.

**Identity state:** This needed the most improvement. Identity used to be a display name in an unsigned browser cookie. I replaced it with server-side sessions and separate player IDs, so display names no longer decide who owns a seat.

I chose to keep names as snapshots inside existing games instead of updating every game when someone renames. This keeps identity separate from display names without adding extra code to keep names in sync.

Overall, I kept the existing state structures where they were good enough and changed identity because the original design caused real correctness and privacy problems.

## Refactoring

Add one entry per change. Each change also gets its own commit, so that your commit history describes each improvement.

### Change 1: Names that say what each function does

- **What I didn't like:** `fire` and `fireAt` differ by two letters but do different jobs: one records a shot on one board, the other runs a whole turn of the game. `isOver` takes a board, even though "over" describes a game. `respond`, `announce` and `safeNext` did not say what they do. In `views.ts`, `statusLabel` and `statusText` had almost the same name but were used in different places.
- **What I asked the AI to do:** Review the names across the repository and suggest renames, each with a reason, for my approval before editing anything. Leave names that were already clear.
- **How the AI responded (what it changed, fixed, etc.):** It suggested eight renames. I changed two of them: `takeShot` instead of its `playTurn`, because it names the action, and `gameStatusText` instead of `turnStatusText`. For that one I asked it to check the code first, and it confirmed the function also writes the text for waiting and finished games, so a turn-only name would have been misleading.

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

  It held back `viewerOf`, `setViewer` and `gameIdOf` because later changes would rewrite them, and suggested keeping `seatOf` because "seat" is used consistently. No behavior changed: 209 of 209 tests, typecheck and 8 of 8 e2e passed.

### Change 2: Split game.ts into types, board, and rules

- **What I didn't like:** `game.ts` was 333 lines doing three jobs: defining the data types, handling one player's board, and running the match (seats, turns, winner). To find the turn logic I had to scroll past ship placement.
- **What I asked the AI to do:** Split it by responsibility without creating lots of tiny files, move the code without changing it, and prove that no tests were lost when the test files moved too.
- **How the AI responded (what it changed, fixed, etc.):** It split the file into `game/types.ts` (data types and `GameError`), `game/board.ts` (coordinates, ship placement, shots, `viewBoard`) and `game/rules.ts` (create, join, seats, turns). `rules.ts` uses `board.ts`, but `board.ts` knows nothing about players or turns. It kept the small coordinate helpers in `board.ts` and did not add an `index.ts` that re-exports everything. A line-by-line comparison showed that only imports and comments changed, and the wrong "pure" comment (see Place 4) was corrected. The tests moved next to the new files, so the test script changed from `src/*.test.ts` to `"src/**/*.test.ts"`. The quotes matter: in Git Bash the unquoted pattern matched only the two new test files and would have silently skipped the other seven. Quoted, Node finds the files itself. Comparing all test names before and after showed 209 both times with no differences. Typecheck and e2e (8 of 8) passed.

### Change 3: Pull the shot checks out of takeShot

- **What I didn't like:** `takeShot` started with four checks (game still waiting, game over, spectator, not your turn) mixed in with its real job of recording the shot and passing the turn.
- **What I asked the AI to do:** Move the checks into a helper that `takeShot` calls. The AI suggested the name `assertCanShoot`. I chose `requireShooterSeat` because the function both checks the shot and returns the shooter's seat. I asked for it to stay private.
- **How the AI responded (what it changed, fixed, etc.):** It moved the four checks, unchanged and in the same order, into `requireShooterSeat`, so `takeShot` now reads: check, record the shot, pass the turn or end the game. Because the helper has no tests of its own, it checked that the existing tests protect it: deleting the turn check made 2 tests fail, and moving the "game over" check after the spectator check made 1 test fail, which shows the order matters. Both experiments were undone. 209 of 209 tests, typecheck and 8 of 8 e2e passed.

### Change 4: Split views.ts so each route file has a matching view file

- **What I didn't like:** `views.ts` was 325 lines holding every page in the app, and nothing linked a view to the route that uses it.
- **What I asked the AI to do:** Split it to match `src/routes/`, keeping the name page in its own file even though it is small so the pattern stays consistent. Move the code without changing it, and check again that no tests were lost.
- **How the AI responded (what it changed, fixed, etc.):** It created `views/layout.ts` (page shell, 404 and error pages), `views/identity.ts`, `views/lobby.ts` and `views/games.ts`. Each route file now imports from the view file with the same name, and `html.ts` moved into `views/` because only the views use it. Only imports and comments changed. It kept `views.test.ts` as one file, because its tests share game fixtures and one test checks every page for inline styles, so splitting it would mean copying the fixtures. The 209 test names matched, typecheck passed, and e2e passed 8 of 8.

### Change 5: Pass the checked viewer and game into handlers instead of casting

- **What I didn't like:** The app had five `viewerOf(req) as string` casts. A cast tells TypeScript "trust me", because the name check happened in separate middleware TypeScript cannot see. If that middleware were removed, the code would still compile and the viewer could be `null`. The "find the game or show a 404" code was also repeated in four routes.
- **What I asked the AI to do:** Remove the casts and the repeated lookups, looking at Express features such as `router.param`. I wanted real type safety, not casts moved somewhere else, and no change in behavior, including the order of the name and game checks.
- **How the AI responded (what it changed, fixed, etc.):** It looked at `router.param` with `res.locals`, which it had suggested in its first plan, and recommended against it for two reasons:
  1. In Express 5's types, `res.locals` is `any`, so even a typo like `res.locals.gaem` compiles. Its proposed fix was a global type declaration saying every handler has a game and a viewer, which is false for most routes.
  2. A small experiment showed the order `param -> requireName -> handler`: `router.param` runs before the route's name check. A visitor with no name opening an unknown game would get a 404 instead of being sent to the name page.

  Instead it wrote two wrapper functions. `withViewer(handler)` looks up the viewer, redirects to the name page if there is none, and otherwise calls the handler with the viewer as an argument. Because of the null check just before that call, TypeScript knows the viewer cannot be null (this is called type narrowing), so no cast is needed. `withViewerAndGame(handler)` checks the name first, then finds the game, then calls the handler with both. All five casts are gone and the game lookup is written once. The two SSE routes are not wrapped: they answer 404 or 401, because redirecting an `EventSource` to the HTML name form would not give it an event stream. When the null check was temporarily removed, `tsc` failed with `Argument of type 'string | null' is not assignable to parameter of type 'string'`. A new test checks that an unknown game without a name still redirects to the name page. 210 of 210 tests, typecheck and 8 of 8 e2e passed.

### Change 6: Random session ID cookie instead of a name cookie

- **What I didn't like:** A player's identity was a plain `player=<name>` cookie that the server fully trusted. Sending only `Cookie: player=Alice` showed Alice's real ships, which we confirmed with `curl`. Even simpler, anyone could type "Alice" into the name form and become Alice. Two people with the same name shared one seat.
- **What I asked the AI to do:** Compare server-side session IDs with signed cookies, check whether `cookie-parser` should replace the hand-written cookie parser, and fix the identity problem without unnecessary complexity.
- **How the AI responded (what it changed, fixed, etc.):** It pointed out that signed cookies do not fix this: anyone can get a properly signed "Alice" cookie by typing "Alice". It then recommended session IDs with each name owned by one session. I rejected that: if Alice renames herself to Sarah, a newcomer could take the name "Alice" and her seat, because seats were still matched by name. We agreed to separate player identity from display names in two steps, and this is the first.
  - **What changed:** The cookie now holds `session=<random id>` from Node's built-in `crypto.randomUUID()`, and the server keeps a Map from session ID to name. An ID the server never issued counts as no name. Renaming keeps the same session. The cookie is `HttpOnly`, so JavaScript on the page cannot read it. Seats were still matched by name until Change 7.
  - **Cookie parser kept:** `cookie-parser` would add a dependency just to read one cookie, which the existing 16-line, tested `parseCookies` already handles. Its signing feature adds little, because a random UUID is very hard to guess. The AI also said `req.cookies` is typed `any`; I pointed out that a runtime check could fix that, so it was not the deciding reason.
  - **Tests:** New tests check that the cookie holds a random ID (not the name) and is `HttpOnly`, that forged and unknown IDs count as no name, and that renaming keeps the session. Because session IDs work like passwords, I asked for proof that they never appear in pages or SSE events. A new test plays part of a game and checks every page, shot response and SSE event. When the AI temporarily put the session ID into the displayed name, that test failed, so it can catch a leak. 217 of 217 tests, typecheck and 8 of 8 e2e passed.

### Change 7: Seats belong to player ids, not display names

- **What I didn't like:** After Change 6, seats were still matched by display name. Anyone who chose "Ana" got Ana's seat and ships, and if Ana renamed herself she lost her own seat.
- **What I asked the AI to do:** Give each player a unique ID from `crypto.randomUUID()` and match seats by that ID, with no extra features. Renaming should keep the seat, and games should keep the name the player joined with (a snapshot). I was not sure whether this was overengineering, so I asked the AI to estimate the size first.
- **How the AI responded (what it changed, fixed, etc.):** It counted the affected code and found most tests could stay as they were, because `seatOf` and `takeShot` still take a string (now an ID instead of a name). It supported snapshot names because game messages already store names as text ("Ana fired at E5: hit!"), so live names would still leave old names behind and would need extra code to keep in sync.
  - **Tests first:** It wrote two regression tests and ran them before changing any code. Both failed as expected: a second session named "Ana" saw all 17 of Ana's ship cells, and Ana lost her seat after renaming to Sarah. Both pass now.
  - **What changed:** A session now maps to a viewer with an `id` and a `name`. The player ID is a separate random ID from the session ID, so the session ID never goes into the game state. Seats are matched by `player.id`, and messages use the display name from the seat.
  - **An AI mistake it caught:** while editing `setViewer`, it wrote `existingId as string`, the same kind of cast Change 5 removed. It rewrote the line without the cast, and a final search found no casts left in the app code.
  - **Tests:** New unit tests check that seats use IDs not names, that two players both named "Bob" can play each other, and that renaming keeps the player ID. The old test "seats players by name" was replaced, because that behavior was the bug. 222 of 222 tests, typecheck and 8 of 8 e2e passed.

### Change 8: Live player names in the game header

- **What I didn't like:** The "Ana vs Ben · Lobby" line was outside `#game-panel`, and live updates only replace what is inside `#game-panel`. When Ben joined, Ana's boards updated but her header still said only "Ana" until she reloaded. We noticed this while testing with three browsers.
- **What I asked the AI to do:** Fix it with an HTMX partial update so the names update when an opponent joins, using the existing HTMX and SSE setup, keeping it simple, keeping it working without JavaScript, and adding an end-to-end test.
- **How the AI responded (what it changed, fixed, etc.):** It moved the line inside the panel, in `gamePanel()`. HTMX already replaces the panel through `sse-swap="panel"` (live updates) and `hx-target="#game-panel"` (a player's own shots), so the names now update with everything else, with no new event, route or JavaScript. It used a new class, `game-players`, instead of `muted`, because two e2e tests find the game message with `#game-panel .muted`. Without JavaScript, the full page still shows the names.
  - **Test first:** The new e2e test failed on the old code (the names never updated) and passes now with no page reload. Two unit tests also check that `gamePanel()` includes the names and that the full page shows them once, inside `#game-panel`.
  - **Why HTMX here:** The project calls for interactive behavior, such as partial updates, built with HTMX attributes. The server sends the HTML for one region and HTMX replaces just that region in every open browser. The fix was to put the names inside that region, not to write JavaScript.
  - **Checks:** 224 of 224 tests, typecheck and 9 of 9 e2e passed, including the new test and the no-JavaScript flow.
