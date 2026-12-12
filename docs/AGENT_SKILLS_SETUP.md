# SellerPiece agent setup

## Reproduce the installation

Check out the reviewed setup revision on a local SellerPiece clone. Commit-tracked `.agents/skills/` is the source of truth on both hosts. Format and hashes are recorded in [skills-lock.json](../skills-lock.json). Run `node scripts/verify-agent-skills.mjs` from the repository root to detect changed, missing or added files. Use `npm ci --ignore-scripts` to reproduce the npm lock with lifecycle scripts disabled; confirm platform prerequisites before rebuilding an existing development checkout. Do not use an unpinned agent-skill installer. Explicitly review any updated upstream source, licenses, dependencies, scripts and file hashes in a separate tooling change.

For CLI skill recovery, with the exact package available, run the local executable using `install --skills=agents` and compare the resulting Markdown with the tracked copy. The platform-specific example below assumes a repo-root Windows PowerShell. Restore licenses and local instructions from Git. To remove this setup use a normal Git revert of the relevant commits. To remove the CLI independently use `npm uninstall -D --ignore-scripts @playwright/cli` and remove its skill, hash entries and config only if unused. Keep `@playwright/test` and existing screenshot assertions.

```powershell
$env:NO_UPDATE_NOTIFIER = '1'
$cli = '.\node_modules\.bin\playwright-cli.cmd'
& $cli --version
# Only when reproducing the skill copy
& $cli install --skills=agents
# Use an already-running isolated synthetic preview on the documented local address
& $cli -s=sellerpiece-review open http://127.0.0.1:5321/app --browser=chrome
& $cli -s=sellerpiece-review resize 1440 900
& $cli -s=sellerpiece-review snapshot
& $cli -s=sellerpiece-review close
```

The install command updates `.gitignore` for `.playwright-cli/`. Session logs and snapshots may contain page data. Use synthetic data, no profile persistence/import, and inspect evidence before committing it. There are no user/global plugin settings, hooks or secrets in the setup.

## Compatibility and discovery

| Host | Expected path | Verification |
| --- | --- | --- |
| Codex project | [Project skill location](https://developers.openai.com/api/reference/cli), `.agents/skills/` | Codex CLI 0.164.0 app-server `skills/list` reported six enabled, repo-scoped skills and zero loader errors. The check used this repository in `cwds` and `forceReload: true`. Fresh picker-driven model invocation was not independently exercised. |
| Cursor project | Cursor [Agent Skills release](https://cursor.com/changelog/2-4) and [canonical shared folder documentation cited by the Cursor forum](https://forum.cursor.com/t/support-for-agent-folder-compatibility/154167/6) | Windows registers Cursor 3.23.12 at `G:/cursor/`, but its executable is inaccessible here. Native discovery and invocation remain pending. Open the same repository root and inspect the skill picker when available. Same canonical files, no duplicated Markdown or symlinks. If the installed version cannot discover the shared directory, use explicit file invocation while verifying the host version. |
| Native EGM | Installed plugin catalog and fresh-context tool | Deferred. Obtain permission for user-level configuration and qualify the full native package separately. [Evaluation](AGENT_SKILLS_EVALUATION.md). |

Installed paths: `.agents/skills/{sellerpiece-development,unslop-audit,sellerpiece-design-taste,web-design-guidelines,sellerpiece-ponytail,playwright-cli}`. Use the named skill in the agent picker where supported, or explicitly request that the agent follow its `SKILL.md`. Use the [routing matrix](AGENT_SKILL_ROUTING.md) for implicit selection. Verify actual discovery before diagnosing invocation; a file on disk is only static evidence.

## Setup evidence

See the [verification report](../reports/agent-skills-setup/README.md) for actual discovery, critique and browser smoke results, test counts, current-state screenshots and remaining owner decisions.
