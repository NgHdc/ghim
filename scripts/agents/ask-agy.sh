#!/usr/bin/env bash
# Run one task with Agy in its own worktree: bash scripts/agents/ask-agy.sh T-019 [branch-suffix]
# Starts agent/agy-<suffix> from dev, builds the packet, runs agy headless; lead reads only the .check line.
set -euo pipefail
export PYTHONUTF8=1 PYTHONIOENCODING=utf-8
TASK="${1:?task id T-xxx required}"
SUFFIX="${2:-$(echo "$TASK" | tr 'A-Z' 'a-z')}"
LEAD="$(cd "$(dirname "$0")/../.." && pwd)"
WT="${AGY_WORKTREE:-$LEAD/../Drem_Gallery-agy}"
AGY="${AGY_BIN:-/c/Users/Admin/AppData/Local/agy/bin/agy.exe}"
MODEL="gemini-4-neon-medium" # AGENTS.md: the only allowed Agy model
[ -z "$(git -C "$WT" status --porcelain)" ] || { echo "fail: agy worktree not clean"; exit 3; }
git -C "$WT" checkout -q -B "agent/agy-$SUFFIX" dev
mkdir -p "$WT/out/agents" "$WT/out/logs"
PACKET="$(cd "$WT" && node scripts/agents/board.mjs packet "$TASK")"
cd "$WT"
"$AGY" -p "$PACKET" --model "$MODEL" --mode auto --output-format text --print-timeout "${AGY_TIMEOUT:-1800s}" < /dev/null > "out/logs/$TASK.log" 2>&1 || echo "EXIT=$?" >> "out/logs/$TASK.log"
head -1 "out/agents/$TASK.check" 2>/dev/null || echo "fail: no .check written"
