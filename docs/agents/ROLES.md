# Roles
| Role | Who | Model / how | Worktree · branch | Does | Never |
| --- | --- | --- | --- | --- | --- |
| Human | owner | — | — | approves plan, accounts, keys, schedule | relays messages between agents |
| Lead | Claude Code | — | `Drem_Gallery-dev` · `dev` (main dir stays on `main` for the 07:30/19:30 price schedule) | architecture, task contracts, review, merge, real agent runs, deploy, release | do worker-sized work |
| Code worker | Codex CLI | `codex exec --skip-git-repo-check -s workspace-write -c sandbox_workspace_write.network_access=true -C <worktree> "<packet>" < /dev/null` | `Drem_Gallery-codex` · `agent/codex` | code, tests, CLI | merge, tag, deploy, real Agy runs |
| Docs/research worker | Agy | `agy -p … --model gemini-4-neon-medium --output-format stream-json` | `Drem_Gallery-agy` · `agent/agy-*` | user docs, place data, research, the in-app browser agent (Traveloka) | code outside its `files:` |

Quota notes: machine RAM is limited — one Codex task at a time; never run Codex and a real Agy browser pass together.
