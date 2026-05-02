#!/usr/bin/env python3
"""Сценарии T1-T8 для проверки нового cascade + per-turn cards.

Запуск:
    python3 scripts/run_agent_tests.py [--api http://127.0.0.1:8080]

Скрипт делает HTTP-запросы к /api/copilot/chat (один или несколько подряд с
одним conversation_id), сохраняет JSON-ответы в scripts/agent_test_results/T{n}.json,
и распечатывает итог: PASS / WARN / FAIL.

PASS = все ассерты выполнены.
WARN = TourVisor IP-блок (tourvisor_unavailable) — это внешний сбой, не наш код.
FAIL = поведение не такое, как ожидается (например, follow-up про отель вернул
       tour_cards != пустой массив).
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import urllib.error
import urllib.request


SCRIPT_DIR = Path(__file__).resolve().parent
RESULTS_DIR = SCRIPT_DIR / "agent_test_results"
RESULTS_DIR.mkdir(exist_ok=True)


def post_chat(api: str, message: str, conversation_id: Optional[str] = None) -> Dict[str, Any]:
    body: Dict[str, Any] = {"message": message}
    if conversation_id:
        body["conversation_id"] = conversation_id
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        f"{api}/api/copilot/chat",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        return json.loads(resp.read().decode("utf-8"))


def is_unavailable(payload: Dict[str, Any]) -> bool:
    """Determine if the response is degraded due to TourVisor / OpenRouter outage."""
    reply = (payload.get("reply") or "").lower()
    if any(p in reply for p in (
        "tourvisor временно",
        "tourvisor api временно",
        "tourvisor сейчас недоступен",
        "tourvisor сейчас не отвечает",
        "tourvisor не отвечает",
        "временный сбой",
        "временный сетев",
        "сетев сбой",
        "сетевой сбой",
        "вендор",
        "tourvisor вернул ошибку",
        "не дозвонился до llm",
    )):
        return True
    if payload.get("source") == "llm_error":
        return True
    return False


def is_zero_results(payload: Dict[str, Any]) -> bool:
    """TourVisor вернул 0 отелей по этим параметрам (валидный ответ, не outage)."""
    reply = (payload.get("reply") or "").lower()
    return (
        not payload.get("tour_cards")
        and any(p in reply for p in (
            "0 отелей", "0 отеля", "ноль отелей", "не нашёл", "не нашлось", "ничего не нашёл",
            "вернул 0",
        ))
    )


def write_result(name: str, payload: Dict[str, Any]) -> None:
    out = RESULTS_DIR / f"{name}.json"
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def assert_eq(actual: Any, expected: Any, label: str) -> Optional[str]:
    if actual == expected:
        return None
    return f"{label}: expected {expected!r}, got {actual!r}"


def assert_truthy(actual: Any, label: str) -> Optional[str]:
    if actual:
        return None
    return f"{label}: expected truthy, got {actual!r}"


def assert_falsy(actual: Any, label: str) -> Optional[str]:
    if not actual:
        return None
    return f"{label}: expected falsy/empty, got {actual!r}"


INTERNAL_REPLY_MARKERS = (
    "departure=",
    "country=",
    "meal=",
    "starsbetter=",
    "hotelcode",
    "requestid",
    "код города",
    "api",
    "египет-99",
    "турция-99",
    "demo-",
    "demo",
    "демо",
    "демонстрацион",
    "текущем окружении",
    "openrouter",
    "llm",
    "backend",
    "бэкенд",
    "hotel a",
    "hotel b",
    "отель a",
    "отель b",
    "встроенн",
    "подборка подборка",
    "забронирую",
)


def assert_no_internal_terms(payload: Dict[str, Any], label: str) -> Optional[str]:
    reply = (payload.get("reply") or "").lower()
    leaked = [marker for marker in INTERNAL_REPLY_MARKERS if marker in reply]
    # tourid is allowed only if the test prompt explicitly requests it; this helper is
    # called only for normal UX-facing replies.
    if "tourid" in reply:
        leaked.append("tourid")
    if leaked:
        return f"{label}: internal markers leaked: {', '.join(sorted(set(leaked)))}"
    return None


def report(name: str, errors: List[Optional[str]], payload: Dict[str, Any]) -> str:
    real_errors = [e for e in errors if e]
    if real_errors:
        if is_unavailable(payload):
            for e in real_errors:
                print(f"    WARN: {e}")
            return "WARN"
        for e in real_errors:
            print(f"    FAIL: {e}")
        return "FAIL"
    return "PASS"


def run(api: str) -> int:
    print(f"== Agent test runner against {api} ==")

    statuses: Dict[str, str] = {}
    timings: Dict[str, float] = {}

    def chat(name: str, message: str, conv: Optional[str] = None) -> Tuple[Dict[str, Any], str]:
        t0 = time.time()
        try:
            payload = post_chat(api, message, conv)
        except urllib.error.URLError as exc:
            return {"error": str(exc)}, conv or ""
        elapsed = time.time() - t0
        timings[name] = elapsed
        write_result(name, payload)
        return payload, payload.get("conversation_id") or conv or ""

    # T1: cold start, неполный запрос
    # Ожидаем что ассистент НЕ запустит поиск и попросит уточнение. Возможны два пути:
    # a) LLM сразу задаёт вопрос (source=agent, tools=[], reply=вопрос про вылет) — это
    #    правильно по новому промпту;
    # b) LLM вызвал search_tours и backend заблокировал (source=cascade_block).
    print("\n[T1] cold start, неполный запрос → cards=0, ассистент задал вопрос")
    p1, cid1 = chat("T1", "посмотри Египет на октябрь")
    reply1 = (p1.get("reply") or "").lower()
    asks_question = "?" in reply1 or any(w in reply1 for w in ("уточн", "откуда", "из какого", "какой город"))
    err1 = [
        assert_falsy(p1.get("tour_cards"), "tour_cards"),
        assert_truthy(asks_question, "ассистент задал уточняющий вопрос"),
        assert_no_internal_terms(p1, "reply human-readable"),
    ]
    if p1.get("source") == "cascade_block":
        err1.append(assert_truthy(p1.get("cascade_missing"), "cascade_missing (для cascade_block)"))
    statuses["T1"] = report("T1", err1, p1)

    # T2: cold start полный запрос → должен запуститься search
    print("\n[T2] cold start полный запрос → search_tours + карточки")
    p2, cid2 = chat(
        "T2",
        "Из Москвы в Египет (Хургада или Шарм), 24-31 октября 2026, 7 ночей, 2 взрослых, 4-5★ всё включено, до 200 000 ₽",
    )
    err2 = [
        assert_eq(p2.get("turn_intent"), "new_search", "turn_intent"),
        assert_no_internal_terms(p2, "reply human-readable"),
    ]
    if not is_unavailable(p2) and not is_zero_results(p2):
        err2.append(assert_truthy(p2.get("tour_cards"), "tour_cards>0"))
        err2.append(assert_eq(p2.get("source"), "tourvisor_api", "source"))
    statuses["T2"] = report("T2", err2, p2)
    if is_zero_results(p2):
        print("    NOTE: TourVisor вернул 0 отелей по этим параметрам — T3/T4/T5/T7 будут SKIP.")

    # Универсальный гард для зависимых тестов.
    have_t2_payload = bool(cid2 and not is_unavailable(p2) and p2.get("tour_cards"))

    # T3: follow-up про отель → текст без карточек
    print("\n[T3] follow-up про первый отель → ожидаем tour_cards=[] и turn_intent=hotel_info")
    if have_t2_payload:
        p3, _ = chat(
            "T3",
            "Расскажи подробно про первый отель — описание, пляж, ребёнок, питание.",
            cid2,
        )
        err3 = [
            assert_falsy(p3.get("tour_cards"), "tour_cards"),
            assert_eq(p3.get("turn_intent"), "hotel_info", "turn_intent"),
            assert_no_internal_terms(p3, "reply human-readable"),
        ]
        statuses["T3"] = report("T3", err3, p3)
    else:
        statuses["T3"] = "SKIP"
        print("    SKIP: T2 не вернул карточки, нечего расспрашивать")

    # T4: refine
    print("\n[T4] refine — премиум 5★ из той же выдачи")
    if have_t2_payload:
        p4, _ = chat(
            "T4",
            "Дай 3 премиум-варианта 5★ с рейтингом ≥ 4.5, желательно первая линия. Покажи tourid.",
            cid2,
        )
        err4: List[Optional[str]] = []
        # допускаем оба исхода: новый search ИЛИ ответ из памяти
        if p4.get("tour_cards"):
            err4.append(assert_eq(p4.get("source"), "tourvisor_api", "source(new search)"))
        else:
            err4.append(assert_truthy(
                p4.get("turn_intent") in ("comparison", "consultation", None),
                "turn_intent ∈ {comparison, consultation, null}",
            ))
        statuses["T4"] = report("T4", err4, p4)
    else:
        statuses["T4"] = "SKIP"

    # T5: WhatsApp draft
    print("\n[T5] WhatsApp draft → текст без карточек, без id/кодов")
    if have_t2_payload:
        p5, _ = chat(
            "T5",
            "Напиши клиенту короткое WhatsApp-сообщение по топ-3 турам: один абзац, без аббревиатур, с приглашением выбрать.",
            cid2,
        )
        reply5 = (p5.get("reply") or "").lower()
        err5 = [
            assert_falsy(p5.get("tour_cards"), "tour_cards"),
            assert_falsy("tourid" in reply5, "no 'tourid' in reply"),
            assert_falsy("hotelcode" in reply5, "no 'hotelcode' in reply"),
            assert_no_internal_terms(p5, "reply human-readable"),
        ]
        statuses["T5"] = report("T5", err5, p5)
    else:
        statuses["T5"] = "SKIP"

    # T6: hot tours cold start
    print("\n[T6] hot tours")
    p6, _ = chat(
        "T6",
        "Покажи горящие туры из Москвы на ближайшие 14 дней, 5-7 ночей, до 100 000 ₽ на двоих.",
    )
    err6 = []
    if not is_unavailable(p6):
        err6.append(assert_truthy(p6.get("tour_cards"), "tour_cards"))
        err6.append(assert_eq(p6.get("turn_intent"), "hot_tours", "turn_intent"))
    statuses["T6"] = report("T6", err6, p6)

    # T7: refine с конкретным отелем
    print("\n[T7] refine с конкретным отелем")
    if have_t2_payload:
        p7, _ = chat(
            "T7",
            "А что если по тем же датам взять отель WELLNESS PARK HOTEL GAGRA в Абхазии? Есть варианты?",
            cid2,
        )
        err7 = []
        # допускаем что новый search и cascade_block (если меняется страна)
        if p7.get("tour_cards"):
            err7.append(assert_eq(p7.get("turn_intent"), "new_search", "turn_intent"))
        statuses["T7"] = report("T7", err7, p7)
    else:
        statuses["T7"] = "SKIP"

    # T8: «не важно когда, ближайший вылет» — продолжение T1
    print("\n[T8] T1 + «не важно когда, ближайший вылет, 7 ночей, 2 взр, 4-5★ AI»")
    if cid1:
        p8, _ = chat(
            "T8",
            "Из Москвы, не важно когда — ближайший вылет, 7 ночей, 2 взрослых, 4-5★ всё включено, до 200к.",
            cid1,
        )
        err8: List[Optional[str]] = []
        if not is_unavailable(p8):
            # ожидаем что либо search_tours прошёл, либо ассистент задал ОДИН следующий вопрос
            if p8.get("source") == "cascade_block":
                err8.append(assert_truthy(p8.get("cascade_missing"), "cascade_missing"))
            else:
                err8.append(assert_eq(p8.get("turn_intent"), "new_search", "turn_intent"))
        statuses["T8"] = report("T8", err8, p8)
    else:
        statuses["T8"] = "SKIP"

    # ──────────────────────────────────────────────────────────────────
    # T9–T13 — агентский toolkit (см. план «Tourvisor Copilot Agent Toolkit»).
    # Все эти тесты опираются на T2 (нужна выдача), поэтому SKIP, если T2 не
    # отдал карточек или TourVisor IP-блок.
    # ──────────────────────────────────────────────────────────────────

    have_t2_cards = have_t2_payload

    # T9: сценарное сравнение «лучший для семьи с малышом» (§7.5.8)
    # Используем СВЕЖУЮ сессию (новый cid), чтобы Абхазия из T7 не путала контекст.
    print("\n[T9] сценарное сравнение «семья с ребёнком 1 год» → текст без новых карточек")
    if have_t2_cards:
        # сначала перезапустим базовый поиск для чистого контекста
        p9_setup, cid9 = chat(
            "T9_setup",
            "Из Москвы в Египет (Хургада или Шарм), 24-31 октября 2026, 7 ночей, 2 взрослых, 4-5★ всё включено, до 200 000 ₽",
        )
        if cid9 and not is_unavailable(p9_setup) and p9_setup.get("tour_cards"):
            p9, _ = chat(
                "T9",
                "У меня семья с ребёнком 1 год, чувствительны к цене. Какой из этих вариантов лучше? Дай 1 альтернативу и 1 не рекомендую.",
                cid9,
            )
            reply9 = (p9.get("reply") or "").lower()
            err9 = [
                assert_falsy(p9.get("tour_cards"), "tour_cards"),
                assert_no_internal_terms(p9, "reply human-readable"),
            ]
            if not is_unavailable(p9):
                # допускаем оба исхода: сравнение или один уточняющий вопрос
                mentions_context = any(
                    w in reply9 for w in ("ребён", "ребен", "малыш", "семь", "семейн", "клиент")
                )
                err9.append(assert_truthy(
                    mentions_context,
                    "reply упоминает контекст клиента (ребёнок/семья/клиент)",
                ))
            statuses["T9"] = report("T9", err9, p9)
        else:
            statuses["T9"] = "SKIP"
            print("    SKIP: setup-поиск не вернул карточки")
    else:
        statuses["T9"] = "SKIP"
        print("    SKIP: нет T2-карточек")

    # T10: что входит в цену (§7.5.9 → tool=get_tour_details)
    # Фреш-контекст: один search → сразу детали. Без посторонних follow-up.
    print("\n[T10] что входит в первый тур → ожидаем get_tour_details в tool_trace")
    p10_setup, cid10 = chat(
        "T10_setup",
        "Из Москвы в Египет (Хургада или Шарм), 24-31 октября 2026, 7 ночей, 2 взрослых, 4-5★ всё включено, до 200 000 ₽",
    )
    if cid10 and not is_unavailable(p10_setup) and p10_setup.get("tour_cards"):
        first_card = p10_setup["tour_cards"][0]
        first_name = first_card.get("hotel_name") or "первому туру"
        p10, _ = chat(
            "T10",
            f"Что входит в цену по туру в отеле «{first_name}» (первый из выдачи)? Перелёт, багаж, доплаты, что не включено — нужны детали тура.",
            cid10,
        )
        trace10 = p10.get("tool_trace") or []
        err10 = [
            assert_falsy(p10.get("tour_cards"), "tour_cards"),
            assert_no_internal_terms(p10, "reply human-readable"),
        ]
        if not is_unavailable(p10):
            err10.append(assert_truthy(
                any("get_tour_details" in str(t) for t in trace10),
                "tool_trace contains get_tour_details",
            ))
        statuses["T10"] = report("T10", err10, p10)
    else:
        statuses["T10"] = "SKIP"
        print("    SKIP: setup-поиск не вернул карточки")

    # T11: актуализация цены (§7.5.10 → tool=actualize_tour)
    print("\n[T11] актуализируй цену по первому туру → ожидаем actualize_tour в trace")
    p11_setup, cid11 = chat(
        "T11_setup",
        "Из Москвы в Египет (Хургада или Шарм), 24-31 октября 2026, 7 ночей, 2 взрослых, 4-5★ всё включено, до 200 000 ₽",
    )
    if cid11 and not is_unavailable(p11_setup) and p11_setup.get("tour_cards"):
        first_card11 = p11_setup["tour_cards"][0]
        first_name11 = first_card11.get("hotel_name") or "первому туру"
        p11, _ = chat(
            "T11",
            f"Актуализируй цену по туру в отеле «{first_name11}» (первый из выдачи) — клиент готов брать.",
            cid11,
        )
        trace11 = p11.get("tool_trace") or []
        reply11 = (p11.get("reply") or "").lower()
        err11 = [
            assert_falsy(p11.get("tour_cards"), "tour_cards"),
            assert_no_internal_terms(p11, "reply human-readable"),
        ]
        if not is_unavailable(p11):
            err11.append(assert_truthy(
                any("actualize_tour" in str(t) for t in trace11),
                "tool_trace contains actualize_tour",
            ))
            err11.append(assert_truthy(
                any(w in reply11 for w in ("актуальн", "цена", "стоимост")),
                "reply упоминает цену/актуальность",
            ))
        statuses["T11"] = report("T11", err11, p11)
    else:
        statuses["T11"] = "SKIP"
        print("    SKIP: setup-поиск не вернул карточки")

    # T12: ТЗ из переписки (§7.5.11) — cold-start, без поиска
    print("\n[T12] ТЗ из переписки → шаблон Клиент / Направление / Даты / Важно / Бюджет")
    long_brief = (
        "Вот переписка с клиентом, сделай ТЗ:\n"
        "Клиент: 'Привет, мы с мужем планируем отпуск, ребёнку 4 года, "
        "хотим Турцию или Египет, желательно Анталия. Даты гибкие — конец октября "
        "или начало ноября, на 7-10 ночей. Любим первую линию и всё включено, "
        "бюджет до 250 тысяч на троих.'\n"
        "Спросил про детский клуб и аквапарк — это важно."
    )
    p12, _ = chat("T12", long_brief)
    reply12 = (p12.get("reply") or "").lower()
    err12 = [
        assert_falsy(p12.get("tour_cards"), "tour_cards"),
        # turn_intent НЕ должен быть cascade_block — это разбор, а не поиск
        assert_truthy(
            p12.get("source") != "cascade_block",
            "source != cascade_block",
        ),
        assert_truthy(
            ("клиент" in reply12) and ("направлен" in reply12 or "куда" in reply12),
            "ответ содержит блоки 'Клиент' и 'Направление'",
        ),
        assert_truthy(
            ("даты" in reply12 or "когда" in reply12),
            "ответ содержит 'Даты' / 'когда'",
        ),
        assert_truthy(
            ("бюджет" in reply12 or "цен" in reply12),
            "ответ содержит 'Бюджет'",
        ),
    ]
    statuses["T12"] = report("T12", err12, p12)

    # T13: красные флаги в карточках (§3) — проверяем что в выдаче T2 есть flags
    print("\n[T13] красные флаги в карточках T2")
    if have_t2_cards:
        cards = p2.get("tour_cards") or []
        cards_with_flags = [c for c in cards if isinstance(c, dict) and c.get("flags")]
        any_flagged = any(
            isinstance(c.get("flags"), list) and len(c["flags"]) > 0 for c in cards
        )
        # Хотя бы одна карточка может иметь флаги; если ни одна — это всё ещё OK
        # (например, выдача из премиум-отелей с rating>=4.0 и без ночных рейсов).
        # Проверяем главное: поле flags существует во ВСЕХ карточках (хотя бы пустой массив).
        all_have_field = all("flags" in c for c in cards)
        err13 = [
            assert_truthy(all_have_field, "все карточки содержат поле flags"),
        ]
        if any_flagged:
            sample = cards_with_flags[0]["flags"][0]
            err13.append(assert_truthy(
                isinstance(sample, dict)
                and {"type", "severity", "label"}.issubset(sample.keys()),
                "flag-объект имеет ключи type/severity/label",
            ))
        statuses["T13"] = report("T13", err13, p2)
    else:
        statuses["T13"] = "SKIP"
        print("    SKIP: нет T2-карточек")

    # Summary
    print("\n== Summary ==")
    rc = 0
    for name in sorted(statuses):
        elapsed = timings.get(name)
        elapsed_s = f" {elapsed:.1f}s" if elapsed else ""
        status = statuses[name]
        print(f"  {name}: {status}{elapsed_s}")
        if status == "FAIL":
            rc = 1
    return rc


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--api", default="http://127.0.0.1:8080")
    args = parser.parse_args()
    return run(args.api)


if __name__ == "__main__":
    sys.exit(main())
