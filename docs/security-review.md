# Security review — step 7

> Review of the whole code (server, client, configuration) at the end of step 7, with the dubbing game finished.
> To be redone for each new game or change of the foundation, with the list of security invariants of [architecture.md §8](architecture.md).

## 1. Method

- Reading of the whole exposed surface: HTTP routes (`core/http/`), Socket.IO events (`core/realtime/io.ts`), rooms and sessions (`core/rooms/`), engine (`core/engine/runner.ts`), media (`core/media/`), content (`core/content/`), configuration and logging; on the client side, token storage, network calls and rendering of the texts coming from players.
- Point-by-point check of the security invariants and of the "requirement → mechanism" table ([architecture.md §8](architecture.md)).
- End-to-end tests (Playwright) on the **production build**: real CSP, real origin check, real browsers (Chrome; Brave configured), fake microphone.
- `npm audit`: no known vulnerability.

## 2. Fixes made

| Problem                                                                                                                                                                                                                                                | Severity | Fix                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Behind a proxy (`TRUST_PROXY=true`), the client's address was the **first** entry of `X-Forwarded-For`, which the client writes itself. By changing it at every request, all the per-IP limits (creation, wrong codes, connections) could be bypassed. | Medium   | Only the **last** entry, added by our proxy, is kept (HTTP and Socket.IO). Tests: `http.test.ts`, `client-ip.test.ts`.       |
| A refusal by the game during a file upload (e.g. two simultaneous uploads of the same take: `TAKE_LOCKED`) became a 500 error logged as a crash.                                                                                                       | Low      | The HTTP error handler returns `409 { error: CODE }`. Test: `errors.test.ts`.                                                |
| "Zalgo" nicknames: dozens of combining marks stacked on one letter overflow onto the display of the other players.                                                                                                                                     | Low      | At most 4 combining marks per character (real scripts and emoji use fewer). Tests: `nickname.test.ts`.                       |
| No test proved that aborting in the middle of a round deletes the takes not yet presented (step 6).                                                                                                                                                    | —        | Integration test added (`media.test.ts`), and end-to-end check: after "Stop the game", the take can no longer be downloaded. |

## 3. Verified invariants

- **Inputs**: every socket event goes through `handle(event, schema, run)` (zod), every HTTP route through `parseInput`; the phase, the host role and the participation are checked by `RoomManager` and `GameRunner` before any processing.
- **Token**: 256 bits, hashed (SHA-256) on the server, sent in `auth` (Socket.IO) and `Authorization` (HTTP), never in a URL or a log.
- **Voice takes**: allowed types, binary signature, size bounded by the video's duration (checked before and during reception), random ids from the server, authenticated route with `no-store`, RAM only, deletion at the end of a round, of a game, on abort, on room closing, and after 2 h at most.
- **Logs**: method, route pattern, status, duration, internal room id. No IP, no nickname, no code, no request body; the limiters' keys are HMACs of the IP.
- **Browser**: no `dangerouslySetInnerHTML` (ESLint rule), no third-party resource; the strict CSP (`'self'`) causes no violation on the complete application (checked by the E2E tests, which fail at the slightest console error).
- **Rate limiting**: room creation, code attempts, file uploads, socket messages, connections per IP.
- **Production**: generic error answers (`{ error: CODE }`, `INTERNAL` without details).

## 4. Remaining risks

| Risk                                                                                                                                                               | Severity | Current or possible countermeasure                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The code (or the link) is enough to get in. A kicked player can come back with the same code.                                                                      | Low      | Deliberate choice (no account). The host can close the room and open another one.                                                       |
| Any participant can download a take during its presentation (that is how it is played), and so keep it. The other players also hear the takes and can record them. | Low      | Inherent to the game; notice on the home page. Takes are only reachable by the players of the room, and only during their presentation. |
| A player can send any valid audio (loud noise, inappropriate content), decoded by the other players' browsers.                                                     | Low      | Game among friends; kicking is possible. Up-to-date browsers decode audio in an isolated way.                                           |
| Homoglyphs in nicknames (a Cyrillic "А" imitates "A").                                                                                                             | Low      | Case-insensitive uniqueness only; acceptable among friends.                                                                             |
| Saturation: an attacker with many IPs can fill the 100 rooms or the 300 MB media quota.                                                                            | Low      | Empty rooms closed after 10 min, media bounded; if needed, extra limiting at the proxy level (step 8).                                  |
| Large-scale code search (network of machines).                                                                                                                     | Very low | 2.2 billion codes, blocking after 10 wrong codes per IP.                                                                                |
| Socket.IO connection attempts without a valid token: not limited (only authenticated connections are counted, 30 per IP).                                          | Very low | Guessing a 256-bit token is impossible; each attempt costs one hash.                                                                    |
| `TRUST_PROXY=true` assumes a single proxy and a Node port that is not directly reachable (`HOST=127.0.0.1`), otherwise `X-Forwarded-For` can be forged again.      | To check | Deployment configuration (step 8).                                                                                                      |
| HTTPS depends on the deployment.                                                                                                                                   | To check | Caddy (step 8); HSTS and `upgrade-insecure-requests` turn on automatically with an `https://` origin.                                   |
| Token in `sessionStorage`: readable by an injected script.                                                                                                         | Low      | Strict CSP, no injected HTML, no dependency loaded at run time.                                                                         |

## 5. Review of "Qui est le + ?" (who's-most, October 2026)

New surface: upload of one photo per player (PNG), read again by all the players of the room; cut-out in the browser (WebAssembly, hence `'wasm-unsafe-eval'` in `script-src`); questions read from `content/whos-most/selection.txt`.

| Problem                                                                                                                                                                 | Severity | Fix                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only the PNG signature was checked: a file under 1 MB could announce 50,000 × 50,000 pixels (decompression bomb) and exhaust the memory of the other players' browsers. | Low      | The server requires a valid `IHDR` header and at most 1024 px per side (`MAX_IMAGE_SIDE`, `core/media/sniff.ts`); the client sends 512 px. Tests. |

Verified: photos served only by the authenticated route (`no-store`, `image/png`, `nosniff`), to the participants only, during the game; deleted by the game at the end of the game and by the foundation (end, abort, closing, 2 h at most); never on disk. The vote only targets a present player (zod, then the game's check). The questions are displayed as text (React escapes them). MediaPipe's model and WASM are served by the site itself (model committed, WASM pinned by the fingerprint of `package-lock.json`).

| Remaining risk                                                                                                                               | Severity | Current or possible countermeasure                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| Any player of the room can keep the others' photos (they download them to display them).                                                     | Low      | Inherent to the game, like the takes; among friends.                                                                |
| An inappropriate photo (any valid PNG image) is shown to everybody.                                                                          | Low      | Kick by the host; game among friends.                                                                               |
| `'wasm-unsafe-eval'` allows the compilation of WebAssembly by the site's scripts.                                                            | Very low | No JavaScript `eval`; only the site's scripts (`'self'`) run, an injected script could already do everything in JS. |
| A game longer than 2 h would lose its photos (maximum lifetime of the media): heads replaced by initials. Not a flaw, a limit to know about. | —        | Keep games short, or lengthen `ttlMs` if the case arises.                                                           |

## 6. Review of "Incognito" (incognito, October 2026)

New surface: text answers and notes typed by the players, a secret (who is behind which first name) kept by the server, questions read from `content/incognito/selection.txt`.

Verified: the first-name ↔ player mapping is never in a view before the unmasking (a test compares the exact keys of the matching view, and the players' order is drawn independently of the first names); a player cannot answer twice, answer an old question, link his own first name or someone unknown (`ALREADY_ANSWERED`, `STALE_QUESTION`, `OWN_ALIAS`, `UNKNOWN_PLAYER`); payloads are strict zod schemas with length limits (answer 120, note 30, at most 10 links); notes are private to their author; everything is displayed as text (React escapes it). The only limit raised in the foundation is the length of a text line (80 → 160 characters), checked by the content loader.

| Remaining risk                                                                      | Severity | Current or possible countermeasure                          |
| ----------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------- |
| A player can reveal his first name in his answers (a rule of the game, not a flaw). | —        | Part of the game: the others try to guess from the writing. |
| An offensive answer is shown to everybody.                                          | Low      | Kick by the host; game among friends.                       |

## 7. Review of locked games and "Donropokys" (donropokys, December 2026)

New surface: a password per locked game (`GAME_PASSWORDS`), a JSON board file read at startup, trades between players, a 3D scene (three.js, bundled and served by the site).

Verified: the password is asked by the server both to create and to join (tests); digests are compared in constant time; 10 wrong guesses block the address for 10 minutes, even with the right password afterwards; a locked game without a password is not offered (forgetting it does not open it); a malformed variable stops the startup without repeating its value; the password is never logged. The decks are not in the views. Every amount, space and player of an action is a strict zod schema, then checked against the state; a trade is checked when proposed **and** when accepted. 2,400 random games did not break the invariants (cash never negative, bank stock, cards, ownership). The CSP is unchanged.

| Remaining risk                                                                               | Severity | Current or possible countermeasure                                              |
| -------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------- |
| The password is shared among friends and kept in the browser's storage: it can be passed on. | Low      | An entry code, not an account: change `GAME_PASSWORDS` and restart to renew it. |
| Guessing from many addresses.                                                                | Low      | Choose a password that is not a common word; the limits apply per address.      |
| Two players can agree to give everything to each other.                                      | —        | A rule of the game among friends, not a flaw.                                   |

## 7 bis. Review of "Blind test" (blind-test, December 2026, revised January 2027)

New surface: music files served to one device, two seats more in the rooms of this game, a presenter who knows the answers.

**The music is protected by copyright**: it must not be reachable by the public. It stays out of git, creating a room takes the password of the game (`locked: 'create'`), and no address gives a file without a session.

Verified (tests, and by hand with ten devices): only the television of a running game can download, and only the current track and the next one (404 for the presenter and the players, 401 without a session); the identifiers are hashes, the file names never leave the server; links in the folder are ignored, so nothing outside it can be served; the answer is only in the presenter's view before it is revealed, the categories only in theirs; only the presenter can choose the television, play, judge and correct the scores, only the television can report its sound; a buzz carries the number of its track, and is refused when the music has not started, when the player is locked or when somebody else is answering; the QR code is drawn in the page, without calling any service.

| Remaining risk                                                                                         | Severity | Current or possible countermeasure                                                                           |
| ------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------ |
| Whoever knows the password can make a television of their own device, and keep the files it downloads. | Medium   | Only give the password to friends; change it in `GAME_PASSWORDS`; remove `content/blind-test` when not used. |
| The guests join with the code of the room alone.                                                       | Low      | They cannot download anything unless the presenter chooses their device; 10 wrong codes block the address.   |
| A television downloads whole files (up to 50 MB each): a large folder uses bandwidth.                  | Low      | One track in advance only; the presenter sets the pace.                                                      |

## 8. Repository security

- **Before each commit** (`.githooks/pre-commit`, enabled by `npm install`): gitleaks looks for a secret in the staged changes, Prettier checks the format of the staged files. A commit that fails is refused.
- **GitHub Actions** (`.github/workflows/ci.yml`), at each push to `main` and **every Monday**: `npm run check`, build, `npm audit`, gitleaks over the whole history. A failure sends an e-mail to the repository's author: that is how a vulnerability discovered in an existing dependency is reported without anybody pushing. Actions pinned by SHA fingerprint, read-only token.
- **Dependabot** (`.github/dependabot.yml`) keeps the fingerprints of the actions up to date. The npm dependencies are not updated through pull requests (the project commits to `main`): the weekly audit and Dependabot's alerts (repository setting) give warning.

## 9. Limits of the tests

- The microphone is simulated (Chrome's beep): the tests prove the complete chain (recording, upload, decoding and playback of the takes at each player, votes, ranking), not the quality of the audio/video sync, which remains to be judged by ear.
- The tests use the shortest valid video of `content/dubbing`: without a video, they do not start.
- Firefox is not tested (outside the priority target).
