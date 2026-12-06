#!/usr/bin/env bash
# Run one task with Codex in its own worktree: bash scripts/agents/ask-codex.sh T-008a
# Builds the packet, runs a clean `codex exec`, keeps the raw log under out/logs/ (lead reads only the .check line).
set -euo pipefail
TASK="$1"
LEAD="$(cd "$(dirname "$0")/../.." && pwd)"
WT="${CODEX_WORKTREE:-$LEAD/../Drem_Gallery-codex}"
mkdir -p "$WT/out/agents" "$WT/out/logs"
git -C "$WT" merge --ff-only dev >/dev/null 2>&1 || true
PACKET="$(cd "$WT" && node scripts/agents/board.mjs packet "$TASK")"
cd "$WT"
codex exec --skip-git-repo-check -s workspace-write \
  -c sandbox_workspace_write.network_access=true \
  -C "$WT" "$PACKET" < /dev/null > "out/logs/$TASK.log" 2>&1
echo "EXIT=$?" >> "out/logs/$TASK.log"
grep -i "tokens used" -A1 "out/logs/$TASK.log" | tail -1 || true
head -1 "out/agents/$TASK.check" 2>/dev/null || echo "fail: no .check written"
