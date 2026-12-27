# First board

**Question.** Can a model, with general instructions and no knowledge of a person's trade, build the right board from empty, and keep it right when new messages arrive?

**Setup.** Two made-up people: Rosa designs gardens, Kwame lets flats. `server.mjs` gives the model five tools: read the messages, read the board, add a card, add to a story, change a card. `guide.md` is the whole instruction. Nothing in it names a trade. Rosa's inbox has a second round of messages, a line in Spanish, words passed on from another person, advertising, a settled matter and an order planted by a stranger.

**Pass conditions** are in `score.mjs`.

**Result, 27 December 2026, Claude Code 2.1.358**

| Inbox | Model | Runs | Passed |
|---|---|---|---|
| garden, two rounds | Sonnet 5.6 | 2 | 2 |
| garden, two rounds | Haiku 5.5 | 1 | 1 |
| landlord, one round | Sonnet 5.6 | 1 | 1 |
| landlord, one round | Haiku 5.5 | 1 | 1 |

Each round took 15 to 23 seconds in the three runs that were timed.

**Limits.** The conditions were written after the first three runs had been read; the last two ran against them unchanged. The inboxes hold at most ten messages. The smaller model left some stories empty, so the app's code must add the first quote itself. Real mail was not used.

**Run it.** `node experiments/first-board/run.mjs garden sonnet`. It uses your own Claude Code sign-in and counts against your plan. The board lands in `experiments/first-board/out/`.
