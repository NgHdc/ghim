# USAGE — tokens and time per task
Baseline before T0 (old style: 4–8.5 KB Vietnamese spec + "read these ~10 files"):
| Task | Agent | Tokens | Minutes | Result |
| --- | --- | --- | --- | --- |
| Traveloka real pass (T6) | agy | 28,774 | ~1 | ok, 10 flights |
| Vietjet real pass (T6) | agy | 85,360 | — | blocked (WAF/CAPTCHA) |
| T8 (single big task) | codex | — | — | killed: machine low on RAM |

After T0 (packet = AGENTS.md + contract + REPOMAP lines, ~6–7 KB):
| Task | Agent | Tokens | Minutes | Fix attempts | Check |
| --- | --- | --- | --- | --- | --- |
| T-008a | codex | 101,348 (budget 60k) | ~40 | 0 + 3 lead fixes on review | pass |
| T-016 | codex | 66,031 (budget 80k) | ~18 | 0 + 3 lead fixes (UA→Wikimedia 429, utm, trim order) | pass |
| T-017 | codex | 70,679 (budget 80k) | ~12 | 0 + 3 lead fixes (mì bò≠beef_bowl, dish from name, one branch per chain) | pass |
| T-018 | codex | 91,933 (budget 70k) | — | 0 | pass |
| T-019 | agy | — | ~3 | 0 + 3 lead fact fixes (COMEBUY 海神=sencha, 康青龍, 春水堂 claim) | pass |
| T-008b | codex | 92,840 (budget 70k) | ~20 | 0 | pass (Blob op cost found in review) |
| T-008c | codex | 66,501 (budget 70k) | ~11 | 0 + lead: drop unused vercel dep | pass |
| T-009 | agy | — | — | 0 | pass |
| T-020 | codex | 65,986 (budget 70k) | ~15 | 0 + lead: zoom to central Taipei on toggle | pass |
