#!/usr/bin/env bash
# 5 travel-agent scenarios via /api/copilot/chat. Times each run, prints summary.
set -u
API="${API:-http://127.0.0.1:8080}"
OUT_DIR="$(cd "$(dirname "$0")" && pwd)/scenario_results"
mkdir -p "$OUT_DIR"

run_scenario() {
  local id="$1"; shift
  local label="$1"; shift
  local prompt="$1"; shift
  local started ended elapsed
  echo "================================================================"
  echo "[#$id] $label"
  echo "Prompt: $prompt"
  started=$(python3 -c 'import time;print(time.time())')
  local body
  body=$(python3 - "$prompt" <<'PY'
import json, sys
print(json.dumps({"message": sys.argv[1]}))
PY
)
  curl -sS --max-time 180 -H "Content-Type: application/json" \
    -X POST "$API/api/copilot/chat" -d "$body" \
    > "$OUT_DIR/sc${id}.json"
  ended=$(python3 -c 'import time;print(time.time())')
  elapsed=$(python3 -c "print(round($ended-$started, 2))")
  echo "Elapsed: ${elapsed}s"
  python3 - "$OUT_DIR/sc${id}.json" "$elapsed" "$id" <<'PY'
import json, sys
path, elapsed, sid = sys.argv[1], sys.argv[2], sys.argv[3]
with open(path) as f:
    data = json.load(f)
cards = data.get("tour_cards") or []
tools = data.get("tool_trace") or []
reply = (data.get("reply") or "").strip()
preview = (reply[:280] + "…") if len(reply) > 280 else reply
print(f"  cards: {len(cards)}  tools: {tools}")
print(f"  conversation_id: {data.get('conversation_id')}")
print(f"  reply preview: {preview}")
print(f"  source: {data.get('source')}")
PY
}

run_scenario 1 "Семейный поиск (Турция, Белек, июнь, 4-5★, AI, до 300к)" \
  "Семья 2+1, ребёнку 6 лет. Из Москвы в Турцию, Белек, начало июня 2026, 7 ночей, 4-5★, всё включено, бюджет до 300 000 ₽."

run_scenario 2 "Египет, бюджетный вариант на октябрь" \
  "Двое взрослых, без детей. Москва - Египет (Хургада или Шарм), 7 ночей в конце октября 2026, 4-5★, всё включено, до 200 000 ₽."

run_scenario 3 "Горящие туры (любая страна, до 150к)" \
  "Покажи горящие туры из Москвы с вылетом в ближайшие 14 дней, бюджет до 150 000 ₽ на двоих, 5-7 ночей. Любая тёплая страна."

run_scenario 4 "Премиум-апсейл по существующему поиску" \
  "Возьми текущий поиск по Турции и предложи 3 варианта премиум-сегмента 5★+ для апсейла: с акцентом на пляж первой линии и рейтинг от 4.5."

run_scenario 5 "Сообщение клиенту в WhatsApp по найденным турам" \
  "Сформируй короткое WhatsApp-сообщение клиенту по последним 3 предложенным турам. Один абзац, без аббревиатур, без служебных id, с приглашением выбрать."

echo
echo "Done. Raw responses saved to $OUT_DIR/sc1..sc5.json"
