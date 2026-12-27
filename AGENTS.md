# Best Boy: rules for agents

- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before you change code, and [docs/BRIEF.md](docs/BRIEF.md) before you add a feature.
- Prove a change with `python3 check.py --fast`, then `--only <step>` for each slow step it touches.
- See the app through `node e2e/smoke.mjs evidence`: it drives the real screens and core headless, in a temporary folder, and leaves pictures in `evidence/`. Never drive a real window.
- Everything in this repository is public. Tests, examples and pictures use made-up people at `example.com`. `tools/check_public.py` refuses the rest.
- The app is for any person in any trade. A name, a trade or a tool that belongs to one person goes in settings, never in code or prompts.
- No code path sends a message. A change that adds one needs the maintainer's written decision in the brief first.
- Source files carry no comments. Explain in `docs/`, prove in tests.
