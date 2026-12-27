# The team server's interface

One Node 24 process serves the built client from `team/web/dist` and the API under `/api`. The server imports nothing from the desktop. The client imports the shared screens from `src/` and never `src/core/backend.ts`; `check-package.sh` fails when desktop code reaches the release.

## Files

| File | Job |
|---|---|
| `schema.sql` | Every table, and every permission decision. `bestboy.command` is the only function the server's login may call |
| `domain.ts` | The shape of each command's arguments. Unknown fields are refused |
| `auth.sql`, `auth.ts` | OpenID Connect sign-in, sessions and connected computers. Secrets are stored only as digests |
| `server.ts` | HTTP, limits, headers, compression |
| `fixture.ts` | The test server with made-up sign-ins. Never released |
| `../src/share/team.ts` | The types both doors share, and the translation from a board action to a command |

## HTTP

| Route | Who | Does |
|---|---|---|
| `GET /api/login`, `/api/callback` | Anyone | Sign-in with the provider the server was set up with. `?again=1` forces a new one |
| `GET /api/me` | Session | The person, their teams, the teams they wait for, and the CSRF token |
| `POST /api/command` | Session with `X-CSRF` and `Origin`, or a computer's bearer key | `{command, args}` |
| `POST /api/device-code` | Session under an hour old | A code for one computer, good for 10 minutes |
| `POST /api/device` | Anyone with the code | Swaps `{code}` for a 180-day key, once |
| `POST /api/forget-devices`, `/api/logout` | Session | Ends every connected computer, or this session |

A member who types the exact name of a project they are not in can tell that it exists, because project names are unique in a team. Nothing else about it shows.

Errors are `{error}` in words a person can read: 400 wrong input, 401 sign in, 403 not allowed or not there (the two are never told apart), 409 changed meanwhile, 429 too many.

## Commands

Reads: `me`, `teams` (administrator), `snapshot {teamId, since?}`, `seenAs {teamId, personId}`. `snapshot` returns only `{change}` when nothing changed since `since`. `seenAs` returns the caller's own cards as that person gets them.

Writes carry `requestId`. A repeated request returns the first result and does nothing, and the same ID with other arguments is a 409.

| Command | Arguments beside `teamId` | Who |
|---|---|---|
| `newTeam` | `name, mine?` (no `teamId`) | Administrator |
| `suspend` | `personId, on` (no `teamId`) | Administrator |
| `headLink` | | Administrator |
| `invite` | `role: member or guest` | Head |
| `join` | `token` (no `teamId`) | Anyone signed in |
| `answerJoin` | `personId, yes, role` | Head. The administrator answers for a new head only while the team has none. `role` is the one shown on screen; a changed one is a 409 |
| `setRole`, `remove` | `personId`, `role` | Head |
| `projectPerson` | `projectId, personId, on` | Head |
| `addCard` | `kind, lane, title, project, priority, due?` | Any member or guest |
| `share` | `card, personId` | Any. The same `card.origin` updates the copy and keeps the team's notes and lane |
| `editCard` | `cardId, revision, patch` | Owner, or a head who sees it: everything. The person doing it: `lane` and `answer` |
| `takeBack` | `cardId` | Owner, or a head who sees it |
| `addNote`, `editNote` | `cardId, text, re?` or `noteId` | Anyone who sees the card. Only one's own notes can be edited |
| `park` | `cardId, until` | Anyone who sees it, for themselves only |

## Rules the tests hold

- Each write locks the team row, so a change racing a removal lands before it or not at all.
- Each command reads live membership. Nothing about access is cached in a session.
- `change` goes up with every write to a team. A client that sees the same number has missed nothing.
