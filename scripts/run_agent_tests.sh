#!/usr/bin/env bash
# Прогон сценариев T1-T8 для нового cascade + per-turn cards.
set -eu
API="${API:-http://127.0.0.1:8080}"
exec python3 "$(dirname "$0")/run_agent_tests.py" --api "$API"
