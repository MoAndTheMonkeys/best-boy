# How Best Boy is built

## The parts

| Part | Where | Job |
|---|---|---|
| Screens | `src/` | React. The same board, card, mind map and slate run in the desktop app and in the team page |
| Host | `src/core/host.ts` | What a place gives the screens: opening links, pictures, drafts, the assistant, sharing. `src/app/host.ts` is the desktop's, `team/web/` has the team page's |
| Core | `src-tauri/src/core/` | Rust: the board, mail, files, search, jobs, the AI programs |
| Tools | `src-tauri/src/mcp.rs` | The only way an AI reaches anything. [The connector](MCP.md) |
| Helper | `src-tauri/src/agent.rs` | The background process: reads mail, updates the index, reminders, the assistant's scheduled checks |
| Team server | `team/` | Shared cards for a team. [Running it](TEAM.md) |

## Where things live

- **The workspace** is a folder the owner chooses. The app writes only in `Best Boy/` inside it: `board.json`, one `events-<device>.jsonl` for each computer, and `attachments/`. Every change is one appended line, so two computers can share a synced folder without overwriting each other. The board on screen is `board.json` plus all the lines, in order.
- **The app's data folder** holds `state.db` (settings, jobs, chats, activity), `mail.db` (the copied mail) and `index.db` (words of notes and file names). `mail.db` and `index.db` can be deleted and are read again. Deleting `state.db` loses your settings, chats, reminders and connections.
- **Passwords** live in the Mac's keychain.

## One rule in each place

| Rule | Where it holds |
|---|---|
| Nothing sends | No send function exists. An email draft opens in the owner's mail app through a `mailto:` address |
| Mail is only read | `core/mail.rs` opens folders with `EXAMINE` and fetches with `BODY.PEEK` |
| Nothing is written through a link | The board, its event files and pictures refuse a link inside the work folder. The work folder itself may be a link, because its owner chose it |
| A card shows its real source | `card_propose` takes a message's ID, and the code copies its writer with the address, its words and its link from the stored message. Only mail in the Sent folder counts as yours. An unknown ID is refused |
| A card is not proposed twice | `card_propose` takes a key and refuses one that is open |
| A quote has a speaker | `card_note` refuses a time, a channel or a receiver without the person who said it, and shows words passed on as such. The guide tells the assistant to name the speaker of every quote |
| Each role gets only its tools | `allowed` in `mcp.rs`. A scheduled check cannot write drafts or close a card |
| An AI run has no other tools | `core/engine_cli.rs` starts the owner's own Claude Code or Codex, unmodified, with this connector only. They start in the app's own folder, so a settings file or a `CLAUDE.md` in the workspace has no effect. The request and the board go in through standard input and a private file, never on the command line. Claude Code keeps every way it has to sign in, and the app offers none of its own |
| A sweep cannot run away | A daily cap, a turn limit and a time limit |
| Private words stay out of a shared card | `src/share/share.ts` sends only the chosen parts, and the team server refuses unknown fields |

## Adding a source

A source has four parts, and mail is the example to copy: a module in `core/` that stores what it read and says how fresh it is, a job in `jobs.rs`, a check in `sources.rs`, and `_recent`, `_read` and `_find` tools in `mcp.rs`. The screens list any source by itself.

## Tests

`python3 check.py` runs everything; `--fast` skips the slow steps. It needs Python 3.11 or later (Apple's own `python3` is older), the test browser (`npx playwright install chromium`) and, for the team steps, PostgreSQL. The browser tests (`e2e/`) drive the real screens against the real Rust core, with a made-up workspace, a pretend mail server and a scripted AI, all in a temporary folder. `BEST_BOY_DRY=1` keeps them away from the keychain and other apps. `experiments/` holds tests with a real AI, run by hand because they use your plan.

## Code from others

The model picker (`src/chat/ModelPicker.tsx`) and the helper's lock (`own_scheduler` in `src-tauri/src/agent.rs`) are adapted from T3 Code and stay under its MIT licence, in `public/T3-LICENSE.txt`. The rest is AGPL-3.0, in `LICENSE`, so the app and the team page link to the source code (`src/core/links.ts`).

## The icon

`icon.svg` at the root is the master: a set radio with one eye. `icon-small.svg` is the same radio drawn plainer, for sizes of 44 pixels and under, where the full one blurs. After changing either, run `npm run icons` on a Mac. That rebuilds the app icons and the copies the web pages use.

`public/icon-animated.svg`, and its copy in `team/web/public`, is the same radio with its eye moving: on opening it reads the cards below it, looks back up and blinks, once, in four seconds. The sidebar, the first screens and the README show it. `icon-loading.svg`, beside it in both folders, is the radio with its eye circling, for a screen that is still loading. Both stay still for anyone who asked their system for less motion. Neither is built by the script, so change them by hand with the master.

The radio's mint, `#79e6c4`, is the app's accent in every look: `--go`, with dark text on it. `--accent` is the same mint for words and lines, and a deeper one in the bright look, where mint on white cannot be read.
