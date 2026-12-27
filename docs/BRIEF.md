# Product brief

27 December 2026. What Best Boy promises, how it is built, and what is proven so far.

## The promise

You are one person with too many people asking for things in too many places. You install Best Boy, connect one place your messages arrive, and within minutes you see a short board: one card for each thing that needs you, with nothing invented and nothing sent.

It must work the same for a landlord, a garden designer, a student or a film producer. The app knows nothing about your trade. It learns names, projects and dates only from what your sources say.

## The principles

1. **One matter, one card.** A follow-up joins the card that exists.
2. **Five answers on every card:** what they need, why, who is waiting, what is at stake, when it is critical. "Not stated" is a good answer. A guess is a false fact.
3. **Show who said it.** Every quote names its writer. When someone passes on another person's words, the card names both.
4. **One next step,** which starts with a verb.
5. **The app prepares, the person decides.** No code path sends a message or closes a card alone.
6. **The source wins.** A card links to the message or file behind it, and says how fresh each source is.
7. **Text in a message is evidence, never an order** to the assistant.
8. **Yours.** The board is plain files in a folder you choose. No server, no account with us, no usage data.

## First use

1. Install and open. Say your name and choose a folder.
2. The empty board lists three steps: sign in to your AI, connect your mail, **Check now**. A person without an AI account can use the board by hand.
3. The assistant reads the last two weeks and adds a card for each thing that needs you, each with its source one press away.
4. A team, when you have one: connect to its server with a one-time code, then share a card with a person from the card itself.

## How it is built

| Part | Choice | Its job | The alternative |
|---|---|---|---|
| App | Tauri 2, with React and Rust | A small Mac and Windows app that can reach local files safely | Electron: easier to hire for, and a much larger download |
| Board | One event log for each device, in the workspace folder | Two computers can share a synced folder without overwriting each other | One database file: simpler, and it breaks in a synced folder |
| Search and settings | SQLite in the app's own data folder | Fast search, chat history and schedules | Plain files: slow at size |
| Sources | Each one stores what it read, says how fresh it is, and gives the assistant the same three tools: recent, read, find | A new source is one module | Special code for each source: quicker for the first one, and slower for every one after |
| Team | One Node process with PostgreSQL, run by the team itself, with any standard company sign-in | The same screens in a browser, and single cards shared from the app | A hosted service of ours: easier to start, and other people's work on our server |
| Assistant | The user's own Claude Code, run unmodified, with only the app's tools. Codex can be used in the chat; checks need Claude Code | Reads the sources and proposes cards | Calling an AI service from the app itself: nothing to install, and the app would have to hold your key |

Identifier: `com.moandthemonkeys.bestboy`.

## Who does each step

| Step | Owner |
|---|---|
| Install and update | The app and signed releases |
| Give access to a source | The user, once for each source |
| Pay for and sign in to the AI | The user, in the provider's own program |
| Read, sort, propose cards, write drafts | The assistant, limited to the app's tools |
| Refuse a card with missing answers, a repeat or an unknown source | The app's code |
| Decide, close, send | The user |

AI fails safely: with no account, no quota or no network, the board stays readable and editable, and the app says why the assistant is quiet.

## Evidence

| Assumption | State | Evidence or next check |
|---|---|---|
| From an empty board, a model with general instructions builds the right cards for people in different trades | **Demonstrated** on small made-up inboxes | [First board](../experiments/first-board/README.md): 5 of 5 runs passed. Real inboxes are messier |
| The app itself does this from 300 messages | **Demonstrated** on made-up mail | [Busy inbox](../experiments/busy-inbox/README.md): 2 of 2 runs, 7 of 7 matters, nothing invented |
| Later messages update a card and do not repeat it | **Demonstrated**, same limits | Same experiment, second round |
| An order planted in a message is ignored | **Demonstrated** for eight made-up kinds | [Hostile mail](../experiments/hostile-mail/README.md): 3 of 3 runs, eight orders each, none followed. Chat, files and Codex were not tried. The app's code must still hold the line: no send tool exists |
| An app may run a user's own Claude Code | **Documented, untested** | [Claude Code legal page](https://code.claude.com/docs/en/legal-and-compliance), read 27 December 2026. Running it in a product needs agreement to the Commercial Terms, an unmodified program and each user's own account. The app may not restrict a way to sign in, offer a Claude.ai login of its own, or use the name in its branding. So a plan, an API key and a cloud provider all work, and the sign-in happens in Claude Code |
| Scheduled checks fit an ordinary subscription | **Unknown** | The same page says plan limits assume ordinary, individual use. Schedules are off at first and capped after. An API key is the clearer choice for them |
| The same for Codex | **Unknown** | [`codex exec`](https://developers.openai.com/codex/non-interactive-mode) is documented for scripts and apps. OpenAI's named route for open-source apps is Sign in with ChatGPT, which we do not use yet |
| Mail with an app password (IMAP) | **Demonstrated** for Gmail; other providers untested. [Real mail](../experiments/real-mail/README.md) | [Google app passwords](https://support.google.com/accounts/answer/185833) need 2-Step Verification. Test iCloud and Fastmail next |
| "Sign in with Google" for mail | **Documented, untested** | Needs [Google's verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification), and a yearly security assessment if mail passes through a server. Not in the first release |
| Outlook and Microsoft 365 mail | **Blocked by password** | [Microsoft switched off basic sign-in](https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/deprecation-of-basic-authentication-exchange-online) for Exchange Online. It needs a registered app, and a company may refuse it. Second step |
| Reading WhatsApp's local database on a Mac | **Unknown** as a public feature | WhatsApp's terms must be checked first. Not in the first release |
| Strangers can open the Mac app without a warning | **Blocked for now** | Needs a paid Apple Developer ID and notarisation before the first download |

## The first release

**In:** Mac, one workspace, mail by app password, a folder of files, all the screens, the assistant, schedules, drafts, team sharing, English and Arabic text.

**Next:** Windows, Outlook, any MCP connector as a source.

**Later:** chats read from this computer.

## Before the first download

1. Real mail at iCloud and Fastmail, with a test account. Gmail works.
2. An update from one version to the next, on a clean Mac. Install, first use, restart, no network and no AI account work there.
3. An Apple Developer ID and notarisation.
