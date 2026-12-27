# Real mail

**Question.** Does the mail source work against a real mail server?

**Run it** with a mailbox of your own and its app password. It prints counts and never a word of the mail. The copy lives in a temporary folder and is removed at the end. No AI is used.

```sh
MAIL_ADDRESS=… MAIL_PASSWORD=… node experiments/real-mail/run.mjs
```

`MAIL_SERVER` names the server when Best Boy does not know the provider.

| Provider | Date | Result |
|---|---|---|
| Gmail | 27 December 2026 | Works. A wrong password is refused, 15 messages came in under 6 seconds, a second read added nothing, and disconnecting left nothing |
| iCloud, Fastmail, others | | Not tried |
