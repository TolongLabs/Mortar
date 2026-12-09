# Tool-agnostic skills home

Canonical location for this project's agent skills, the directory-level sibling of `AGENTS.md`. Harness-specific directories symlink in here rather than holding their own copies, so every tool sees one source of truth:

```
.agents/skills/<name>/          the real skill
.claude/skills/<name>           symlink to ../../.agents/skills/<name>
```

Impeccable is the one exception: its installer writes a separate real copy into `.claude/skills/impeccable/`, which its Claude Code hook runs from.

Most skills here are installed from skills.sh and pinned in `skills-lock.json`; `docs/agents/skills.md` covers those, Impeccable, and how to update them. This file covers only the hand-vendored skills below.

## What's Here

| Skill                         | Invoked by                          | Reach for it when                                                                                                    |
| ----------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `principles`                  | model or `/principles`              | choosing a data shape or types, wiring validation, writing a test, debugging, sequencing a change, reviewing a diff |
| `blast-radius`                | model or `/blast-radius`            | "what could this break" for a small diff you don't trust                                                             |
| `no-comments`                 | model or `/no-comments`             | before review; spawns the `comment-sicko` agent                                                                      |
| `create-verification-skill` | `/create-verification-skill` only | generating this repo's own `verify` skill, which Mortar does not have |
| `maintain-verification-skill` | `/maintain-verification-skill` only | a `verify` skill's feature map has drifted from the app |
| `observability-and-instrumentation` | model or `/observability-and-instrumentation` | adding logging or health reporting, or diagnosing a production unknown                                     |
| `shipping-and-launch`         | model or `/shipping-and-launch`     | pre-merge checks, live demo rollback, demo data reset                                                                |
| `security-and-hardening`      | model or `/security-and-hardening`  | input, sessions, access, uploads, or AI calls that need hardening                                                    |

Where each came from, and every local change, is recorded in `.pstack-provenance` (the first five) and `.addyosmani-provenance` (the last three). Update the matching file when you change a vendored skill.

## Adding A Skill

Put it in `.agents/skills/<name>/`, then link it from Git Bash, in a checkout with `core.symlinks` set to `true`:

```bash
MSYS=winsymlinks:nativestrict ln -s ../../.agents/skills/<name> .claude/skills/<name>
git add .claude/skills/<name> && git ls-files -s .claude/skills/<name>   # mode must be 120000
```

`nativestrict` fails loudly when Windows refuses the link, instead of silently copying the directory. Add the skill to the table above in the same pull request.

## Notes

- **Symlinks need Git support on Windows.** On a Windows checkout without developer mode or `git config core.symlinks true`, these land as plain text files containing the target path and the skills will not load. Linux, WSL, and macOS are fine. Flipping the config alone does not repair a checkout that is already broken, because Git considers those files clean. To recover one:

  ```bash
  # 1. Turn Developer Mode ON in Windows Settings (`start ms-settings:developers`).
  # 2. Sign out and back in: Windows computes token privileges at logon. Confirm with:
  #      whoami /priv | findstr Symbolic
  # 3. Only now does Git have the privilege it needs.
  git config core.symlinks true
  # 4. Delete only the placeholder FILES.
  find .claude/skills -maxdepth 1 -type f -delete
  # 5. Let Git lay them down again, this time as real symlinks.
  git checkout -- .claude/skills/
  # 6. Confirm: arrows in the listing, and mode 120000 still in the index.
  ls -la .claude/skills/ && git ls-files -s .claude/skills/ | head -3
  ```

  Without developer mode, `mklink /J` directory junctions are the privilege-free fallback, since junctions do not require elevation the way symlinks do.
