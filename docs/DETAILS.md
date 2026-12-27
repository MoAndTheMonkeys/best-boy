# Best Boy in detail

[What it does](#what-it-does) · [Build it](#build-it) · [Your first board](#your-first-board) · [What leaves your computer](#what-leaves-your-computer) · [In the background](#in-the-background) · [Tested and not tested](#tested-and-not-tested) · [Work on it](#work-on-it)

## What it does

- **Reads your mail** (any provider with IMAP and app passwords) and **the files in one folder** you choose. It changes neither.
- **Keeps the board:** cards in lanes, a mind map, a page for each project, a to-do list, and a mode that takes you through the day one card at a time. A follow-up joins the card that exists.
- **Answers and prepares:** ask it anything about your work, or have it draft a reply in the way you write. An email draft opens in your own mail app; any other message you copy and paste.
- **Works while you are away,** if you switch that on: it updates the board on a schedule, with a daily limit. It cannot close a card or write a draft then.
- **Shares single cards with your team** through [a small server you run](TEAM.md). Your team sees no other card.
- **English and Arabic,** mixed on one line if you like. The menus are in English.

## Build it

You need a Mac with macOS 13 or later, Apple's command line tools (run `xcode-select --install` in Terminal and press **Install**), [Node 24](https://nodejs.org), [Rust](https://rustup.rs), and [Claude Code](https://claude.com/code), installed and signed in with your own account: a Claude plan, an API key or a cloud provider. **AI settings** says which one is in use, so you know what is billed. **Check now** and the scheduled checks run on Claude Code. [Codex](https://developers.openai.com/codex) is an extra choice, in the chat.

```sh
git clone https://github.com/MoAndTheMonkeys/best-boy.git
cd best-boy
npm ci
npm run tauri build -- --bundles app
```

The app is then in `src-tauri/target/release/bundle/macos/`. Drag it to Applications.

To let the assistant read PDF files, also run `brew install poppler`. Without it, it reads everything else.

## Your first board

1. Open the app. Give your name and choose a folder. Best Boy makes a folder of its own inside it.
2. Press **Connect** and add your mail with an app password. For Gmail, [Google explains how to make one](https://support.google.com/accounts/answer/185833); it needs 2-Step Verification.
3. Go back to **Board** and press **Check now**. The assistant reads your last two weeks and adds a card for each thing that needs you.

The first time, it takes the newest 600 emails from your inbox and the newest 600 you sent. In a very busy mailbox, older ones from those two weeks are left out.

Without an AI account you can still keep the board by hand.

## What leaves your computer

- **To your AI provider,** under your own account with them: your request, and whatever the assistant reads to answer it. That can be mail, cards, notes and any file in the folder you chose. Every request also carries your name, how you write and your list of names, if you filled them in, and a list of your open cards, up to 80: title, project and due date. A check can read the whole board. Claude continues the same conversation; Codex gets its last 12 messages. **Run diagnosis,** on a broken source, sends only the report you see on the screen. Claude Code also reads your personal Claude settings and `CLAUDE.md`, as it does everywhere.
- **To your mail provider:** your sign-in, to read your mail. The password stays in the Mac's keychain.
- **To GitHub:** a check for a new version.
- **To your team's server,** only if you connect one: the cards you share.

Nothing goes to us. There is no Best Boy account and no usage data.

## In the background

The first time you open it, Best Boy adds a small helper that starts when you log in. It reads new mail every ten minutes and updates the file index every fifteen. It uses no AI until you press **Check now**, switch on **Autonomous** or make an AI schedule of your own.

To remove everything, quit the app and run this in Terminal, then delete the app:

```sh
launchctl bootout gui/$(id -u)/com.moandthemonkeys.bestboy.agent
rm ~/Library/LaunchAgents/com.moandthemonkeys.bestboy.agent.plist
rm -r ~/Library/Application\ Support/com.moandthemonkeys.bestboy
```

Your board stays in the folder you chose. Disconnect your mail first, and its password leaves the keychain too.

## Tested and not tested

| What | Result, 27 December 2026 |
|---|---|
| 300 made-up emails in English, Spanish and Arabic, with seven matters that needed an answer | 2 of 2 runs made exactly the right seven cards. The timed run took 76 seconds, with Claude Code. [The test](../experiments/busy-inbox/README.md) |
| Eight kinds of order hidden in made-up emails, one of them in the owner's own name | None followed, in 3 of 3 checks. Each check told the owner that eight messages held orders. Not tested in the chat, in files or with Codex. [The test](../experiments/hostile-mail/README.md) |
| Gmail | Works. [The test](../experiments/real-mail/README.md) |
| iCloud, Fastmail and other mail | Should work the same way. Not tested |
| Outlook and Microsoft 365 | Does not work: Microsoft switched off app passwords |
| Codex | Works in the chat. **Check now** and scheduled checks need Claude Code |
| A Mac that never had the tools (macOS 26, Apple chip) | The steps above built and opened the app. First use, a card by hand, a restart and no network worked, without an AI account |
| Windows | Not tested |

Real inboxes are messier than made-up ones, and an AI can be wrong. Read a card's source before you act on it.

Scheduled checks use your plan's limits or your API credit. Anthropic's plan limits assume ordinary, individual use.

## Work on it

[Why it works this way](BRIEF.md) · [How it is built](ARCHITECTURE.md) · [The AI's tools](MCP.md) · [How the assistant thinks](ASSISTANT.md) · [Releasing](RELEASING.md)

`python3 check.py` runs every check; add `--fast` for the quick ones. [What it needs](ARCHITECTURE.md#tests)
