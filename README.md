# Tourvisor AI Copilot Demo

Локальный прототип AI-помощника для турагента, встроенный в mock-интерфейс Tourvisor PRO.
Кнопка `AI подбор` открывает поверх страницы модальное окно — свободный диалог в стиле «на вылет AI».
Ассистент сам разбирает запрос клиента, ходит в API TourVisor (или в demo-каталог), показывает карточки отелей и подробные модалки с фото и описанием.

## Что входит

- `frontend/` — Next.js + Tailwind UI: точная стилизация под Tourvisor PRO + центрированный диалог (как в naviletai).
- `backend/` — Flask приложение с
  - реальным OpenAI / OpenRouter tool-calling агентом (`backend/app.py`),
  - клиентом TourVisor API (`backend/tourvisor_client.py`),
  - набором инструментов (`backend/function_schemas.json`),
  - системным промптом для агентского режима (`backend/prompts/system_prompt_agent_copilot.md`),
  - DEMO-каталогом из 8 отелей с реальными фото (`backend/demo_data.py`).
- `.sources/mgp_v2`, `.sources/naviletai` — оригинальные репозитории (только для справки).

## Два режима работы

Бэкенд автоматически определяет режим по наличию переменных окружения. Эндпоинт `GET /api/health` возвращает `mode`.

| Режим      | Условие                                                        | Поведение                                                                                              |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `live`     | `OPENAI_API_KEY` + `TOURVISOR_AUTH_LOGIN` + `TOURVISOR_AUTH_PASS` | Полноценный LLM-агент с tool-calling по реальному API TourVisor. Туры, фото, описания — живые.        |
| `llm_only` | только `OPENAI_API_KEY`                                        | LLM работает, но `search_tours` отдаёт DEMO-карточки. Полезно для отладки промпта без лимитов TourVisor. |
| `tv_only`  | только TourVisor                                               | LLM выключен; диалог идёт в DEMO-режиме (rule-based) поверх живого API (нечасто полезно).             |
| `demo`     | ни одного ключа                                                | Полностью офлайн: rule-based парсилка + 8 demo-отелей с реальными фото. Идеально для первого знакомства. |

## Быстрый старт (DEMO режим, без ключей)

В отдельных вкладках терминала:

```bash
# 1) backend
cd backend
python3 -m pip install -r requirements.txt
python3 app.py
# → запущен на http://127.0.0.1:8080
```

```bash
# 2) frontend
cd frontend
npm install
NEXT_PUBLIC_API_URL=http://127.0.0.1:8080 npm run dev
# → открыть http://localhost:3000
```

В правом верхнем углу страницы `Tourvisor` нажмите кнопку `AI подбор`. Появится модальный диалог. Можно писать в свободной форме:

> «Семья 2+1, ребёнку 6, Турция из Москвы в начале июня, 4-5★, всё включено, до 300к»

В DEMO режиме статус-бар будет жёлтый («Нет ключей LLM и TourVisor»), но карточки и модалка отеля с фото уже будут работать.

## Включение LIVE режима

Создайте `backend/.env` (не коммитится):

```ini
# LLM
OPENAI_API_KEY=sk-or-v1-...           # ключ OpenRouter или OpenAI
OPENAI_BASE_URL=https://openrouter.ai/api/v1
OPENAI_MODEL=openai/gpt-4o-mini       # или anthropic/claude-3.5-sonnet
OPENROUTER_REFERRER=http://127.0.0.1:3000
OPENROUTER_TITLE=Tourvisor AI Copilot Demo

# TourVisor XML API
TOURVISOR_AUTH_LOGIN=ваш_логин_кабинета_tourvisor
TOURVISOR_AUTH_PASS=ваш_пароль
TOURVISOR_BASE_URL=https://tourvisor.ru/xml

# Тюнинг
SEARCH_MAX_WAIT=30
AGENT_MAX_STEPS=8
OPENAI_TEMPERATURE=0.4
LOG_LEVEL=INFO
```

Перезапустите `python3 app.py`. Статус-бар в модалке станет зелёным («LLM + TourVisor подключены»), и агент начнёт реально вызывать `search_tours → get_search_results → get_hotel_info` с настоящими фото и описаниями отелей из TourVisor.

## Что умеет агент

- Свободный диалог (LLM держит контекст, можно менять параметры на лету).
- Tool calling по TourVisor API: `search_tours`, `get_search_results`, `get_hotel_info`, `get_hot_tours`, `get_dictionaries`, `get_current_date`, `continue_search`.
- Карточки приходят прямо из API — фото отеля, рейтинг, питание, ночи, оператор, `tourid`/`hotelcode` для агента.
- Клик по карточке → модалка с фото-галереей, описанием, пляжем, услугами, рейсами и блоком «служебно для агента» (tourid, hotelcode, ТО).
- Агентский тон: показывает технические детали, генерирует драфт сообщения клиенту, не «общается как менеджер B2C».

## API эндпоинты

| Эндпоинт                            | Назначение                                                 |
| ----------------------------------- | ---------------------------------------------------------- |
| `POST /api/copilot/chat`            | Основной чат-эндпоинт. Принимает `{message, conversation_id}`, возвращает `{reply, tour_cards, tool_trace, source, conversation_id}`. |
| `POST /api/v1/chat`                 | Совместимый алиас (как в `mgp_v2`).                        |
| `GET  /api/hotel/<hotelcode>`       | Полные данные отеля (`HotelInfo`) для модалки.             |
| `GET  /api/tour/<tourid>/flights`   | Рейсы и стоимость по туру.                                 |
| `POST /api/reset`                   | Сбросить сессию диалога.                                   |
| `GET  /api/health`                  | Текущий режим (`live`/`llm_only`/`tv_only`/`demo`).        |

## Подсказки для отладки

- Бэкенд логирует каждый tool-call (`tool_call search_tours …`) и каждый запрос в TourVisor (`🌐 TOURVISOR >> search.php …`).
- В UI у каждого ответа агента можно увидеть мелкие чипы — это `tool_trace`, какие функции вызывались.
- В модалке карточки внизу отображается `tourid` и `hotelcode` — используйте для трассировки.

## Лицензия и предостережение

Проект — **локальный прототип**, ничего не деплоится. Картинки в `demo_data.py` — публичные Unsplash. Для продакшена нужно подменить и легализовать дизайн, а также договориться с TourVisor о SDK/iframe.
