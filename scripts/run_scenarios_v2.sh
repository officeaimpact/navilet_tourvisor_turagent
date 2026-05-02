#!/usr/bin/env bash
# 5 travel-agent scenarios with proper conversation chaining: 4 reuses sc2's session, 5 reuses sc3's session.
set -u
API="${API:-http://127.0.0.1:8080}"
OUT_DIR="$(cd "$(dirname "$0")" && pwd)/scenario_results_v2"
mkdir -p "$OUT_DIR"

call_chat() {
  local prompt="$1"
  local cid="${2:-}"
  local out="$3"
  local body
  if [ -n "$cid" ]; then
    body=$(python3 - "$prompt" "$cid" <<'PY'
import json, sys
print(json.dumps({"message": sys.argv[1], "conversation_id": sys.argv[2]}))
PY
)
  else
    body=$(python3 - "$prompt" <<'PY'
import json, sys
print(json.dumps({"message": sys.argv[1]}))
PY
)
  fi
  curl -sS --max-time 200 -H "Content-Type: application/json" \
    -X POST "$API/api/copilot/chat" -d "$body" \
    > "$out"
}

run() {
  local id="$1"; shift
  local label="$1"; shift
  local cid="$1"; shift
  local prompt="$1"; shift
  echo "================================================================"
  echo "[#$id] $label"
  if [ -n "$cid" ]; then echo "  chained_to_session: $cid"; fi
  echo "  prompt: $prompt"
  local started ended elapsed
  started=$(python3 -c 'import time;print(time.time())')
  call_chat "$prompt" "$cid" "$OUT_DIR/sc${id}.json" || true
  ended=$(python3 -c 'import time;print(time.time())')
  elapsed=$(python3 -c "print(round($ended-$started, 2))")
  echo "  elapsed: ${elapsed}s"
  python3 - "$OUT_DIR/sc${id}.json" <<'PY'
import json, sys
try:
    with open(sys.argv[1]) as f:
        data = json.load(f)
except Exception as exc:
    print(f"  parse_error: {exc}")
    sys.exit(0)
cards = data.get("tour_cards") or []
tools = data.get("tool_trace") or []
reply = (data.get("reply") or "").strip()
preview = reply[:300] + ("…" if len(reply) > 300 else "")
print(f"  cards: {len(cards)}  tools: {tools}")
print(f"  conversation_id: {data.get('conversation_id')}")
print(f"  source: {data.get('source')}")
print(f"  reply preview:")
for line in preview.split('\n'):
    print(f"    {line}")
PY
}

# Scenario 1: cold start, family search (Turkey, Belek, June, AI, 300k)
run 1 "Семейный поиск Турция/Белек, июнь, 4-5★, AI, 300к" "" \
  "Семья 2+1, ребёнку 6 лет. Из Москвы в Турцию (Анталия/Белек), 7 ночей в первой половине июня 2026, 4-5★, всё включено, бюджет до 300 000 ₽. Диапазон дат гибкий 1-15 июня."
CID1=$(python3 -c "import json;print(json.load(open('$OUT_DIR/sc1.json'))['conversation_id'])")

# Scenario 2: cold start, Egypt, end of October
run 2 "Египет на октябрь, 4-5★, AI, 200к" "" \
  "Двое взрослых, без детей. Москва - Египет (Хургада или Шарм), 7 ночей в конце октября 2026 (с 24 по 31), 4-5★, всё включено, до 200 000 ₽."
CID2=$(python3 -c "import json;print(json.load(open('$OUT_DIR/sc2.json'))['conversation_id'])")

# Scenario 3: cold start, hot tours
run 3 "Горящие туры из Москвы на ближайшие 14 дней до 150к" "" \
  "Покажи горящие туры из Москвы с вылетом в ближайшие 14 дней, бюджет до 150 000 ₽ на двоих, 5-7 ночей. Любая тёплая страна. Хочу одно лучшее предложение и две альтернативы."
CID3=$(python3 -c "import json;print(json.load(open('$OUT_DIR/sc3.json'))['conversation_id'])")

# Scenario 4: chained to scenario 2 — premium upsell within Egypt search
run 4 "Премиум-апсейл по Египту (chained к sc2)" "$CID2" \
  "Из этой же выдачи по Египту предложи 3 варианта премиум-сегмента (только 5★, рейтинг от 4.5, желательно первая линия). Покажи tourid и hotelcode."

# Scenario 5: chained to scenario 3 — write WhatsApp message based on the hot tours we just got
run 5 "WhatsApp клиенту по горящим (chained к sc3)" "$CID3" \
  "Сформируй короткое WhatsApp-сообщение клиенту по топ-3 предложенным горящим турам: один абзац, без аббревиатур, без служебных id, с приглашением выбрать вариант."

echo
echo "Done. Raw responses in $OUT_DIR"
