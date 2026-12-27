# Security

**Found a hole?** Report it privately with **Report a vulnerability** on this repository's Security page. Please do not open a public issue, and send no real mail or passwords with it.

## What protects you

- **It cannot send.** The app has no code that sends mail or messages. An email draft opens in your own mail app, any other message you copy, and you send it.
- **Mail is only read.** Folders are opened read-only, and nothing is marked, moved or deleted.
- **Passwords** live in the Mac's keychain.
- **The AI gets only this app's tools,** and a scheduled check gets fewer: it cannot write a draft or close a card.
- **Text in a message is evidence, never an order.** The assistant is told so, and the limits above hold even when an AI is fooled.
- **A file cannot give orders to your Mac.** Claude Code runs outside your work folder and ignores any settings file in it.
- **Updates are signed.** The app installs only what this project's key signed.

## What does not

- What the AI reads goes to the provider you chose, under your account with them.
- A program that already runs as you may be able to read the mail password from the keychain, as with other apps that save it there.
- An address in an email can be forged. The card shows it, and your mail provider judges it.
- The board, your notes and the copied mail are ordinary files, as safe as your user account on the computer. If the folder is synced, they are also as safe as that service.

[Everything that leaves your computer](docs/DETAILS.md#what-leaves-your-computer)
