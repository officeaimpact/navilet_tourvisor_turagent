"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Bot, Check, Copy, Loader2, RefreshCcw, Send, Share2, Sparkles, X } from "lucide-react";
import type { FlightOption, TourCard } from "@/lib/types";
import { TourCardComponent } from "@/components/cards/TourCard";
import { HotelDetailModal } from "@/components/detail/HotelDetailModal";
import {
  fetchCopilotHealth,
  resetCopilotSession,
  sendCopilotMessage,
} from "@/lib/api/copilot";
import type { ActualizeResponse } from "@/lib/api";

interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  cards?: TourCard[];
  error?: boolean;
  /** Если backend заблокировал search_tours по cascade — какой первый недостающий слот. */
  cascadeMissing?: string | null;
  /** Слоты, известные backend на момент ответа (показываем ТОЛЬКО во время каскада). */
  slots?: Record<string, string>;
  /** Признак, что это сообщение — часть фазы сбора параметров (показываем чипы). */
  cascadePhase?: boolean;
}

/** Хелпер: безопасное копирование в буфер. clipboard API доступен только в secure-context. */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* ignore — fallback below */
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
    return true;
  } catch {
    return false;
  }
}

/** Кнопка «Поделиться подборкой» — создаёт share-ссылку на backend и копирует её в буфер.
 *  Подборка рендерится отдельной HTML-страницей (см. /share/<id>) без служебных ссылок,
 *  пригодна для отправки клиенту в мессенджер или в письме. */
function ShareCollectionButton({ cards }: { cards: TourCard[] }) {
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  const handle = async () => {
    if (state === "loading") return;
    if (shareUrl && state === "ready") {
      const ok = await copyToClipboard(shareUrl);
      if (ok) {
        setState("ready");
      }
      window.open(shareUrl, "_blank", "noopener,noreferrer");
      return;
    }
    setState("loading");
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8080";
      const res = await fetch(`${apiBase}/api/collection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cards }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const body = (await res.json()) as { share_url: string };
      setShareUrl(body.share_url);
      setState("ready");
      await copyToClipboard(body.share_url);
      window.open(body.share_url, "_blank", "noopener,noreferrer");
    } catch {
      setState("error");
      setTimeout(() => setState("idle"), 2400);
    }
  };

  let label: string;
  if (state === "loading") label = "Готовлю ссылку...";
  else if (state === "ready") label = "Ссылка скопирована";
  else if (state === "error") label = "Не получилось — повторите";
  else label = `Поделиться подборкой (${cards.length})`;

  return (
    <button
      type="button"
      onClick={handle}
      disabled={state === "loading"}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition disabled:opacity-60 ${
        state === "ready"
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : state === "error"
          ? "border-rose-200 bg-rose-50 text-rose-700"
          : "border-slate-200 bg-white text-slate-500 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
      }`}
      title="Создать публичную HTML-подборку для клиента"
    >
      {state === "ready" ? <Check className="h-3 w-3" /> : <Share2 className="h-3 w-3" />}
      {label}
    </button>
  );
}

/** Кнопка «скопировать ответ ассистента». Маленькая, ненавязчивая, показывает состояние. */
function CopyMessageButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handle = async () => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };
  return (
    <button
      type="button"
      onClick={handle}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition ${
        copied
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-slate-200 bg-white text-slate-500 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
      }`}
      title={copied ? "Скопировано" : "Скопировать ответ"}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? "Скопировано" : "Копировать"}
    </button>
  );
}

interface AiCopilotPanelProps {
  open: boolean;
  onClose: () => void;
  onCards: (cards: TourCard[]) => void;
}

const starterPrompt =
  "Семья 2+1, ребёнку 6, Турция из Москвы в начале июня, 4-5★, всё включено, до 300к. Подбери варианты.";

const suggestions: Array<{ label: string; prompt: string }> = [
  {
    label: "Разобрать запрос клиента",
    prompt: starterPrompt,
  },
  {
    label: "Египет до 200к на октябрь",
    prompt:
      "Из Москвы в Египет, 7 ночей, конец октября, 4-5★ на первой линии, всё включено, до 200 000 ₽ за двоих.",
  },
  {
    label: "Топ-3 для подборки",
    prompt:
      "Возьми последний поиск и собери подборку из 3 вариантов: бюджетный, оптимальный, апсейл. Кратко поясни каждый.",
  },
  {
    label: "WhatsApp клиенту",
    prompt:
      "Сформируй короткое WhatsApp-сообщение клиенту по топ-3 турам из выдачи: один абзац, без аббревиатур, мягкий CTA.",
  },
];

/** Быстрые действия — ВТОРАЯ строка в EmptyState и floating-quick-bar в чате.
 *  Это «инструменты турагента» под §7.5 system-prompt'а.
 *
 *  - `withResults` — кнопки, которые имеют смысл, только когда в правой панели уже
 *    есть выдача (`onCards` получил непустой массив).
 *  - `withoutResults` — кнопки, которые работают и до поиска (например, разобрать
 *    переписку с клиентом в ТЗ). */
const quickActionsWithResults: Array<{ label: string; prompt: string }> = [
  {
    label: "Лучший для клиента",
    prompt:
      "Из текущей выдачи выбери лучший вариант под профиль моего клиента. Дай 1 альтернативу и 1, который не рекомендую — кратко по фактам.",
  },
  {
    label: "ТОП-3 для подборки",
    prompt:
      "Собери из текущей выдачи 3 варианта: бюджетный, оптимальный, апсейл. Кратко поясни каждый, без аббревиатур.",
  },
  {
    label: "Сравни 1 и 2",
    prompt: "Сравни первый и второй отель из текущей выдачи: пляж, питание, рейтинг, цена. Кому какой подойдёт.",
  },
  {
    label: "Возражение «дорого»",
    prompt: "Клиент говорит «дорого». Дай 2-3 короткие фразы и предложи альтернативу из текущей выдачи.",
  },
  {
    label: "Альтернатива в этой цене",
    prompt: "Покажи 2 альтернативы в том же бюджете из текущей выдачи и поясни отличия одной строкой.",
  },
  {
    label: "Что входит в первый",
    prompt:
      "Что входит в цену первого тура из выдачи: рейсы, багаж, доплаты, что не включено. Используй детали тура (один тур, не больше).",
  },
];

const quickActionsWithoutResults: Array<{ label: string; prompt: string }> = [
  {
    label: "ТЗ из переписки",
    prompt:
      "Вот переписка с клиентом — собери короткое ТЗ по шаблону: клиент / направление / даты / важно / бюджет. Не запускай поиск, только выжимка.",
  },
];

interface HealthState {
  llm: boolean;
  tourvisor: boolean;
  model?: string;
}

function StatusBar({ health }: { health: HealthState | null }) {
  if (!health) return null;
  const both = health.llm && health.tourvisor;
  if (both) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        LLM + TourVisor подключены
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
      <AlertTriangle className="h-3 w-3" />
      {!health.llm && !health.tourvisor
        ? "Нет ключей LLM и TourVisor"
        : !health.llm
        ? "Нет OPENAI_API_KEY"
        : "Нет TOURVISOR_AUTH_LOGIN/PASS"}
    </span>
  );
}

function EmptyState({
  input,
  setInput,
  isLoading,
  onSubmit,
}: {
  input: string;
  setInput: (value: string) => void;
  isLoading: boolean;
  onSubmit: (prompt?: string) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-8 text-center">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="mb-8"
      >
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-[24px] bg-gradient-to-br from-[#009af3] to-[#1b68d2] text-white shadow-xl shadow-sky-500/25">
          <Sparkles className="h-8 w-8" />
        </div>
        <h2 className="text-3xl font-bold tracking-tight text-slate-950">
          Привет, я помогу подобрать твоему клиенту
          <br />
          лучшее путешествие
        </h2>
        <p className="mt-3 text-sm text-slate-500">
          Веди свободный диалог. Я разбираю запрос, ищу варианты в TourVisor, объясняю выдачу
          и помогаю собрать подборку клиенту.
        </p>
      </motion.div>

      <div className="w-full max-w-3xl">
        <div className="rounded-[30px] border border-slate-200 bg-white p-3 shadow-xl shadow-slate-200/60 transition focus-within:border-sky-300">
          <div className="flex items-end gap-3">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  onSubmit();
                }
              }}
              rows={2}
              className="min-h-12 flex-1 resize-none bg-transparent px-4 py-3 text-sm outline-none placeholder:text-slate-400"
              placeholder="Например: семья 2+1, Турция из Москвы, начало июня, до 300к..."
            />
            <button
              disabled={isLoading || !input.trim()}
              onClick={() => onSubmit()}
              className="mb-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#009af3] text-white transition hover:bg-[#1b68d2] disabled:bg-slate-300"
            >
              {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            </button>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.label}
              onClick={() => onSubmit(suggestion.prompt)}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
            >
              {suggestion.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AiCopilotPanel({ open, onClose, onCards }: AiCopilotPanelProps) {
  const [conversationId, setConversationId] = useState<string>();
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [selectedCard, setSelectedCard] = useState<TourCard | null>(null);
  const [health, setHealth] = useState<HealthState | null>(null);
  /** Количество карточек, последний раз отданных в правую панель. Контекст для
   *  context-aware quickActions: §7.5.8/9/10 имеют смысл только при выдаче. */
  const [lastCardsCount, setLastCardsCount] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    fetchCopilotHealth()
      .then((data) =>
        setHealth({
          llm: !!data.llm_configured,
          tourvisor: !!data.tourvisor_configured,
          model: data.model,
        })
      )
      .catch(() => setHealth({ llm: false, tourvisor: false }));
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [messages, isLoading]);

  const submit = async (rawText?: string) => {
    const message = (rawText ?? input).trim();
    if (!message || isLoading) return;
    setIsLoading(true);
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: message },
    ]);

    try {
      const response = await sendCopilotMessage(message, conversationId);
      setConversationId(response.conversation_id);
      // Только если ход реально построил новые карточки — обновляем правую панель и
      // прикрепляем их к bubble. На follow-up вопросах про отель/WhatsApp карточек
      // не будет, и мы НЕ затираем правую панель (она хранит последнюю выдачу).
      if (response.tour_cards?.length) {
        onCards(response.tour_cards);
        setLastCardsCount(response.tour_cards.length);
      }
      const cascadePhase =
        !!response.cascade_missing ||
        response.turn_intent === "cascade_block";
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: response.reply,
          cards: response.tour_cards?.length ? response.tour_cards : undefined,
          cascadeMissing: response.cascade_missing ?? null,
          // Чипы со слотами рендерим ТОЛЬКО во время фазы сбора каскада,
          // чтобы не засорять обычные ответы (см. user feedback: их видно
          // под каждым сообщением — это лишний шум).
          slots: cascadePhase ? response.slots_collected : undefined,
          cascadePhase,
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            error instanceof Error
              ? `Ошибка backend: ${error.message}`
              : "Не смог обратиться к backend.",
          error: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const resetConversation = async () => {
    if (conversationId) {
      try {
        await resetCopilotSession(conversationId);
      } catch {
        /* noop */
      }
    }
    setConversationId(undefined);
    setMessages([]);
    setInput("");
    setLastCardsCount(0);
    onCards([]);
  };

  /** Зафиксировать конкретный перелёт по выбранному туру.
   *  Локально (без LLM) добавляет в чат:
   *  - user: «Зафиксирована конфигурация ...»
   *  - assistant: подтверждение + ОДНА карточка с обновлённой ценой и summary рейса.
   *  Это деликатный UX: бэкэнд не нужен, ответ мгновенный.
   */
  const handleSelectFlight = (sourceCard: TourCard, option: FlightOption) => {
    const fwd = option.forward[0];
    const bwd = option.backward[0];
    const airline = fwd?.airline || "авиакомпания";
    const fwdSummary = fwd
      ? `${fwd.departure_airport_code || fwd.departure_airport}→${
          fwd.arrival_airport_code || fwd.arrival_airport
        } ${fwd.departure_time}–${fwd.arrival_time}`
      : "перелёт туда";
    const bwdSummary = bwd
      ? `${bwd.departure_airport_code || bwd.departure_airport}→${
          bwd.arrival_airport_code || bwd.arrival_airport
        } ${bwd.departure_time}–${bwd.arrival_time}`
      : "перелёт обратно";

    const newPrice = option.price || sourceCard.price;
    const flightSummary = `${airline} · ${fwdSummary} / ${bwdSummary}`;

    // Если изначально в карточке не было `departure_city` (TourVisor иногда
    // не отдаёт это поле в выдаче) — подставим название аэропорта вылета,
    // чтобы карточка не показывала «—» в модалке после фиксации рейса.
    const fallbackDeparture =
      sourceCard.departure_city ||
      fwd?.departure_airport ||
      fwd?.departure_airport_code ||
      "";

    const updatedCard: TourCard = {
      ...sourceCard,
      price: newPrice,
      date_from: option.date_forward || sourceCard.date_from,
      date_to: option.date_backward || sourceCard.date_to,
      operator: sourceCard.operator,
      tour_id: sourceCard.tour_id,
      departure_city: fallbackDeparture,
      selected_flight: option,
      flight_summary: flightSummary,
    };

    const userMsg = `Зафиксирую конфигурацию: ${sourceCard.hotel_name} — рейс ${airline} (${fwdSummary}).`;
    const baggageNote = fwd?.baggage
      ? `Багаж: ${fwd.baggage}.`
      : "Багаж: уточняется у оператора.";
    const carryNote = fwd?.carry_on ? ` Ручная кладь: ${fwd.carry_on}.` : "";
    const fuelNote =
      option.fuel_charge && option.fuel_charge > 0
        ? ` Топливный сбор: ${option.fuel_charge.toLocaleString("ru-RU")} ₽.`
        : "";
    const onDemandNote = fwd?.on_demand || bwd?.on_demand
      ? " Часть рейса под запрос — нужно подтверждение оператора."
      : "";
    const assistantMsg =
      `Зафиксировал: ${sourceCard.hotel_name} (${sourceCard.hotel_stars}★, ${sourceCard.country}, ${sourceCard.resort}). ` +
      `Перелёт: ${airline}, ${fwdSummary} → ${bwdSummary}. ` +
      `Цена с этим рейсом: ${newPrice.toLocaleString("ru-RU")} ₽ за ${sourceCard.nights} ночей. ` +
      `${baggageNote}${carryNote}${fuelNote}${onDemandNote} ` +
      `Дальше: проверить актуальность цены, сформировать сообщение клиенту или подобрать альтернативу.`;

    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: userMsg },
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content: assistantMsg,
        cards: [updatedCard],
      },
    ]);
  };

  /** Локально (без LLM) добавить две реплики после нажатия «Актуализировать цену»
   *  в модалке. См. system_prompt §7.5.10 — текст в стиле «3 строки максимум». */
  const handleActualize = (sourceCard: TourCard, response: ActualizeResponse) => {
    const userMsg = `Актуализировал цену по «${sourceCard.hotel_name}».`;
    const currency = response.currency || "RUB";
    const fmt = (n?: number | null) =>
      typeof n === "number" && Number.isFinite(n)
        ? `${n.toLocaleString("ru-RU")} ${currency === "RUB" ? "₽" : currency}`
        : "—";

    let priceLine: string;
    if (typeof response.actual_price === "number") {
      const delta = response.delta;
      let suffix = "";
      if (typeof delta === "number" && delta !== 0) {
        suffix =
          delta > 0
            ? ` (выросла на ${fmt(Math.abs(delta))})`
            : ` (упала на ${fmt(Math.abs(delta))})`;
      } else if (delta === 0) {
        suffix = " (без изменений)";
      }
      priceLine = `Актуальная цена: ${fmt(response.actual_price)}${suffix}.`;
    } else if (response.message) {
      priceLine = response.message;
    } else {
      priceLine = "Не удалось получить актуальную цену прямо сейчас.";
    }

    const linkLine = response.operator_link
      ? "Есть прямая ссылка на оператора — можно отправлять клиенту."
      : "Прямой ссылки оператора нет — бронирование через менеджера.";
    const placesLine = response.places_status
      ? `Места: ${response.places_status}.`
      : "";

    const assistantMsg = [priceLine, linkLine, placesLine].filter(Boolean).join(" ");

    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: userMsg },
      { id: crypto.randomUUID(), role: "assistant", content: assistantMsg },
    ]);
  };

  const hasMessages = messages.length > 0;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-5 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.section
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 240, damping: 28 }}
            className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-[34px] border border-white/80 bg-[#f8fafc] shadow-2xl shadow-slate-900/25"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#009af3] to-[#1b68d2] text-white">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-950">Tourvisor AI Copilot</div>
                  <div className="text-xs text-slate-500">
                    Свободный диалог + реальные варианты TourVisor
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBar health={health} />
                {hasMessages ? (
                  <button
                    type="button"
                    onClick={resetConversation}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
                  >
                    <RefreshCcw className="h-3.5 w-3.5" />
                    Новый диалог
                  </button>
                ) : null}
                <button
                  className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100"
                  onClick={onClose}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </header>

            {!hasMessages ? (
              <EmptyState
                input={input}
                setInput={setInput}
                isLoading={isLoading}
                onSubmit={(prompt) => void submit(prompt)}
              />
            ) : (
              <div className="flex min-h-0 flex-1 flex-col bg-white">
                <div ref={scrollRef} className="min-h-0 flex-1 space-y-6 overflow-y-auto bg-[#fbfcfe] px-6 py-6">
                  {messages.map((message) => {
                    const isUser = message.role === "user";
                    return (
                      <div key={message.id} className="space-y-4">
                        <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                          {!isUser && (
                            <div className="mr-2 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600">
                              <Bot className="h-4 w-4" />
                            </div>
                          )}
                          <div className={`flex max-w-[78%] flex-col gap-1.5 ${isUser ? "items-end" : "items-start"}`}>
                            <div
                              className={`rounded-3xl px-5 py-3 text-sm leading-relaxed shadow-sm ${
                                isUser
                                  ? "rounded-tr-md bg-[#009af3] text-white"
                                  : message.error
                                  ? "rounded-tl-md border border-rose-200 bg-rose-50 text-rose-700"
                                  : "rounded-tl-md border border-slate-100 bg-white text-slate-800"
                              }`}
                            >
                              <div className="whitespace-pre-wrap">{message.content || "(пусто)"}</div>
                              {!isUser && message.cascadeMissing ? (
                                <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                                  <AlertTriangle className="h-3 w-3" />
                                  Жду параметр: {message.cascadeMissing}
                                </div>
                              ) : null}
                              {/* Чипы со слотами рендерим только во время фазы сбора каскада */}
                              {!isUser && message.cascadePhase && message.slots && Object.keys(message.slots).length > 0 ? (
                                <div className="mt-2 flex flex-wrap gap-1 text-[11px] text-slate-500">
                                  {Object.entries(message.slots).map(([k, v]) => (
                                    <span key={k} className="rounded bg-slate-50 px-1.5 py-0.5">
                                      {k}: {v}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                            {!isUser && !message.error && message.content ? (
                              <div className="ml-1 flex flex-wrap items-center gap-1.5">
                                <CopyMessageButton text={message.content} />
                                {message.cards && message.cards.length > 0 ? (
                                  <ShareCollectionButton cards={message.cards} />
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {message.cards?.length ? (
                          <div className="ml-10 grid gap-3">
                            {message.cards.map((card) => (
                              <TourCardComponent
                                key={`${message.id}-${card.tour_id}`}
                                card={card}
                                onDetails={setSelectedCard}
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  {isLoading ? (
                    <div className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm text-slate-500 shadow-sm">
                      <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
                      Ищу варианты в TourVisor и собираю подборку...
                    </div>
                  ) : null}
                </div>

                <div className="border-t border-slate-100 bg-white p-4">
                  {/* Quick actions — инструменты турагента (context-aware §7.5) */}
                  <div className="mb-3 flex flex-wrap gap-2">
                    {(lastCardsCount > 0
                      ? quickActionsWithResults
                      : quickActionsWithoutResults
                    ).map((qa) => (
                      <button
                        key={qa.label}
                        type="button"
                        disabled={isLoading}
                        onClick={() => void submit(qa.prompt)}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-600 transition hover:-translate-y-0.5 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-50"
                      >
                        {qa.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-end gap-3 rounded-[28px] border border-slate-200 bg-slate-50 p-2 focus-within:border-sky-300 focus-within:bg-white">
                    <textarea
                      value={input}
                      onChange={(event) => setInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          void submit();
                        }
                      }}
                      rows={2}
                      placeholder="Напишите ассистенту, поменяйте параметры или вставьте сообщение клиента..."
                      className="min-h-10 flex-1 resize-none bg-transparent px-4 py-3 text-sm outline-none placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      disabled={isLoading || !input.trim()}
                      onClick={() => void submit()}
                      className="mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#009af3] text-white transition hover:bg-[#1b68d2] disabled:bg-slate-300"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </motion.section>

          <AnimatePresence>
            {selectedCard ? (
              <HotelDetailModal
                card={selectedCard}
                onClose={() => setSelectedCard(null)}
                onSelectFlight={handleSelectFlight}
                onActualize={handleActualize}
              />
            ) : null}
          </AnimatePresence>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
