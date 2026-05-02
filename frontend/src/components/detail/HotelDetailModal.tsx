"use client";

import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Baby,
  Bed,
  Calendar,
  CheckCircle2,
  CheckCircle,
  Clock,
  Dumbbell,
  ExternalLink,
  Luggage,
  MapPin,
  Plane,
  RefreshCw,
  Sparkles,
  Star,
  UtensilsCrossed,
  Waves,
  Wifi,
  X,
} from "lucide-react";
import type { FlightOption, FlightSegment, HotelInfo, TourCard, TourFlights } from "@/lib/types";
import { actualizeTour, fixImageUrl, getHotelInfo, getTourFlights } from "@/lib/api";
import type { ActualizeResponse } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { PhotoGallery } from "@/components/detail/PhotoGallery";
import { HotelMap } from "@/components/map/HotelMap";

interface HotelDetailModalProps {
  card: TourCard | null;
  onClose: () => void;
  /** Если задан — в модалке появляется CTA «Зафиксировать конфигурацию»,
   *  при нажатии модалка закрывается, а в чат уходит карточка с выбранным рейсом. */
  onSelectFlight?: (card: TourCard, option: FlightOption) => void;
  /** Колбэк после успешной актуализации цены — рисует локально две реплики в чате. */
  onActualize?: (card: TourCard, response: ActualizeResponse) => void;
}

function FeatureBlock({
  icon: Icon,
  title,
  content,
}: {
  icon: React.ElementType;
  title: string;
  content?: string;
}) {
  if (!content) return null;
  const items = content
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
          <Icon className="h-4 w-4" />
        </span>
        {title}
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <span key={item} className="rounded-full bg-slate-50 px-3 py-1 text-xs text-slate-600">
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Сопоставляем «свежий» FlightOption из API с тем, что был зафиксирован агентом
 *  в чате. У TourVisor нет стабильного ID варианта, поэтому ориентируемся на
 *  сигнатуру: дата вылета/прилёта, номер первого сегмента, время и аэропорты.
 *  Этого достаточно, чтобы UI не «терял» выбор после повторного открытия. */
function matchFlightOption(
  candidate: FlightOption,
  reference: FlightOption,
): boolean {
  if (!candidate || !reference) return false;
  if (candidate.date_forward && reference.date_forward
      && candidate.date_forward !== reference.date_forward) {
    return false;
  }
  if (candidate.date_backward && reference.date_backward
      && candidate.date_backward !== reference.date_backward) {
    return false;
  }
  const cf = candidate.forward[0];
  const rf = reference.forward[0];
  if (!cf || !rf) return false;
  if (cf.number && rf.number && cf.number === rf.number) {
    return true;
  }
  return (
    cf.departure_time === rf.departure_time &&
    cf.arrival_time === rf.arrival_time &&
    (cf.departure_airport_code || cf.departure_airport) ===
      (rf.departure_airport_code || rf.departure_airport)
  );
}

function calcDuration(depTime: string, arrTime: string, depDate: string, arrDate: string) {
  if (!depTime || !arrTime) return "";
  const [dh, dm] = depTime.split(":").map(Number);
  const [ah, am] = arrTime.split(":").map(Number);
  let mins = ah * 60 + am - (dh * 60 + dm);
  if (depDate && arrDate && depDate !== arrDate) mins += 24 * 60;
  if (mins < 0) mins += 24 * 60;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h} ч ${m > 0 ? `${m} мин` : ""}`.trim();
}

function FlightSegmentCard({ seg, label }: { seg: FlightSegment; label: string }) {
  const duration = calcDuration(
    seg.departure_time,
    seg.arrival_time,
    seg.departure_date,
    seg.arrival_date,
  );
  return (
    <div className="space-y-3 rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="font-semibold uppercase tracking-wide text-slate-400">{label}</span>
        <span>
          {seg.departure_date}
          {duration ? ` · ${duration}` : ""}
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        {seg.airline_logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={seg.airline_logo}
            alt={seg.airline}
            className="h-6 w-6 rounded object-contain"
          />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded bg-sky-50 text-sky-600">
            <Plane className="h-3.5 w-3.5" />
          </span>
        )}
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-slate-900">{seg.airline}</div>
          <div className="text-[11px] text-slate-500">{seg.number}</div>
        </div>
        {seg.on_demand ? (
          <Badge variant="outline" className="ml-auto text-[10px]">Под запрос</Badge>
        ) : null}
      </div>

      <div className="flex items-center gap-3">
        <div className="shrink-0 text-center">
          <div className="text-lg font-bold text-slate-950">{seg.departure_time || "—"}</div>
          <div className="text-[10px] text-slate-500">{seg.departure_airport}</div>
          <div className="text-[10px] font-medium text-slate-500">
            {seg.departure_airport_code}
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center gap-1">
          <div className="text-[10px] text-slate-400">{duration || "в пути"}</div>
          <div className="flex w-full items-center">
            <div className="h-px flex-1 bg-sky-200" />
            <Plane className="mx-1 h-3.5 w-3.5 text-sky-500" />
            <div className="h-px flex-1 bg-sky-200" />
          </div>
          <div className="text-[10px] text-slate-400">
            {seg.departure_airport_code}
            <ArrowRight className="mx-0.5 inline h-2.5 w-2.5" />
            {seg.arrival_airport_code}
          </div>
        </div>
        <div className="shrink-0 text-center">
          <div className="text-lg font-bold text-slate-950">{seg.arrival_time || "—"}</div>
          <div className="text-[10px] text-slate-500">{seg.arrival_airport}</div>
          <div className="text-[10px] font-medium text-slate-500">{seg.arrival_airport_code}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
        {seg.baggage ? (
          <span className="flex items-center gap-1">
            <Luggage className="h-3 w-3" /> Багаж: {seg.baggage}
          </span>
        ) : (
          <span className="flex items-center gap-1 text-slate-400">
            <Luggage className="h-3 w-3" /> Багаж: уточняется у оператора
          </span>
        )}
        {seg.carry_on ? (
          <span className="flex items-center gap-1">Ручная кладь: {seg.carry_on}</span>
        ) : null}
        {seg.flight_class ? (
          <span>
            Класс: {seg.flight_class === "Y" ? "Эконом" : seg.flight_class === "C" ? "Бизнес" : seg.flight_class}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function FlightTab({
  card,
  flights,
  isLoading,
  error,
  selectedIdx,
  onSelectIdx,
  onConfirm,
  hideConfirm,
  onActualize,
  actualizing,
}: {
  card: TourCard;
  flights: FlightOption[] | null;
  isLoading: boolean;
  error: string | null;
  selectedIdx: number;
  onSelectIdx: (idx: number) => void;
  onConfirm: () => void;
  hideConfirm: boolean;
  onActualize?: () => void;
  actualizing?: boolean;
}) {
  if (card.flight_included === false) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center text-sm text-slate-500">
        <Plane className="h-8 w-8 text-slate-300" />
        Этот тур без перелёта.
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center text-sm text-slate-500">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-200 border-t-sky-500" />
        Загружаем варианты перелёта из TourVisor...
      </div>
    );
  }

  if (error || !flights || flights.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center text-sm text-slate-500">
        <Plane className="h-8 w-8 text-slate-300" />
        {error === "expired"
          ? "Данные тура устарели — нужен новый поиск, чтобы получить актуальные перелёты."
          : "Информация о перелётах недоступна. Возможно, оператор ещё не выгрузил рейсы."}
      </div>
    );
  }

  const selected = flights[selectedIdx] || flights[0];
  const fwd = selected.forward[0];
  const bwd = selected.backward[0];

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-2">
        {/* Tariff overview */}
        <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="text-sm font-semibold text-slate-900">Условия тарифа</div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <Luggage className="h-3 w-3" />
              {fwd?.baggage || bwd?.baggage || "багаж по тарифу авиакомпании"}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {selected.fuel_charge && selected.fuel_charge > 0
                ? `Топливный сбор: ${formatPrice(selected.fuel_charge)}`
                : "топливный сбор включён в цену"}
            </span>
            <span>безвозвратный тариф · условия уточнять у оператора</span>
          </div>
        </div>

        {/* Variant selector */}
        {flights.length > 1 ? (
          <div className="space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
              {flights.length} {flights.length === 1 ? "вариант" : "вариантов"} перелёта · выберите один
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {flights.map((f, fi) => {
                const seg = f.forward[0];
                const isActive = fi === selectedIdx;
                const isFixed = card.selected_flight
                  ? matchFlightOption(f, card.selected_flight)
                  : false;
                return (
                  <button
                    key={fi}
                    onClick={() => onSelectIdx(fi)}
                    className={`min-w-[170px] shrink-0 rounded-xl border p-3 text-left transition-all ${
                      isActive
                        ? "border-sky-400 bg-sky-50 ring-1 ring-sky-300"
                        : "border-slate-200 bg-white hover:border-sky-200 hover:bg-sky-50/50"
                    }`}
                  >
                    <div className="mb-1.5 flex items-center gap-2">
                      {seg?.airline_logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={seg.airline_logo} alt="" className="h-4 w-4 rounded object-contain" />
                      ) : null}
                      <span className="truncate text-xs font-medium text-slate-900">
                        {seg?.airline || "Авиакомпания"}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {seg?.departure_time} → {seg?.arrival_time}
                    </div>
                    <div className="mt-1 text-xs font-bold text-slate-900">
                      от {formatPrice(f.price || card.price)}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {isFixed ? (
                        <Badge className="bg-emerald-100 px-1.5 py-0 text-[9px] font-semibold text-emerald-700">
                          Зафиксировано
                        </Badge>
                      ) : null}
                      {f.is_default && !isFixed ? (
                        <Badge className="bg-sky-100 px-1.5 py-0 text-[9px] text-sky-700">
                          Рекомендуем
                        </Badge>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Forward */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span>{card.departure_city || fwd?.departure_airport || "Город вылета"}</span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
            <span>{card.resort || fwd?.arrival_airport || "Курорт"}</span>
          </div>
          <div className="text-[11px] text-slate-500">
            {selected.date_forward}
            {fwd
              ? ` · ${calcDuration(
                  fwd.departure_time,
                  fwd.arrival_time,
                  fwd.departure_date,
                  fwd.arrival_date,
                )}`
              : ""}
          </div>
          {selected.forward.map((seg, i) => (
            <FlightSegmentCard
              key={`fwd-${i}`}
              seg={seg}
              label={selected.forward.length > 1 ? `Сегмент ${i + 1}` : "Прямой рейс"}
            />
          ))}
        </div>

        {/* Backward */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span>{card.resort || bwd?.departure_airport || "Курорт"}</span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
            <span>{card.departure_city || bwd?.arrival_airport || "Город вылета"}</span>
          </div>
          <div className="text-[11px] text-slate-500">
            {selected.date_backward}
            {bwd
              ? ` · ${calcDuration(
                  bwd.departure_time,
                  bwd.arrival_time,
                  bwd.departure_date,
                  bwd.arrival_date,
                )}`
              : ""}
          </div>
          {selected.backward.map((seg, i) => (
            <FlightSegmentCard
              key={`bwd-${i}`}
              seg={seg}
              label={selected.backward.length > 1 ? `Сегмент ${i + 1}` : "Прямой рейс"}
            />
          ))}
        </div>
      </div>

      {/* Sticky footer CTA */}
      {!hideConfirm ? (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-sky-100 bg-sky-50/60 px-4 py-3">
          <div className="text-xs text-slate-700">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Цена с этим перелётом</div>
            <div className="text-base font-bold text-slate-900">
              {formatPrice(selected.price || card.price)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onActualize ? (
              <button
                onClick={onActualize}
                disabled={actualizing}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${actualizing ? "animate-spin" : ""}`}
                />
                {actualizing ? "Актуализирую..." : "Актуализировать цену"}
              </button>
            ) : null}
            <button
              onClick={onConfirm}
              className="inline-flex items-center gap-2 rounded-xl bg-[#009af3] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1b68d2]"
            >
              <CheckCircle className="h-4 w-4" />
              Зафиксировать конфигурацию
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function HotelDetailModal({
  card,
  onClose,
  onSelectFlight,
  onActualize,
}: HotelDetailModalProps) {
  const [hotelInfo, setHotelInfo] = useState<HotelInfo | null>(null);
  const [flights, setFlights] = useState<TourFlights | null>(null);
  const [flightsLoading, setFlightsLoading] = useState(false);
  const [flightsError, setFlightsError] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  // Если в карточке уже зафиксирован конкретный перелёт — открываем модалку
  // сразу на вкладке «Перелёт», чтобы агент видел свой выбор и не считал, что
  // он «потерялся». Это покрывает кейс из скриншотов: открытие повторно
  // отправленной карточки с заранее выбранным рейсом.
  const [tab, setTab] = useState<"hotel" | "flight">(
    card?.selected_flight ? "flight" : "hotel",
  );
  const [gallery, setGallery] = useState<{ images: string[]; start: number } | null>(null);
  const [actualizing, setActualizing] = useState(false);
  const [actualizeError, setActualizeError] = useState<string | null>(null);

  const handleActualize = async () => {
    if (!card) return;
    setActualizing(true);
    setActualizeError(null);
    try {
      const data = await actualizeTour(card.tour_id);
      onActualize?.(card, data);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "error";
      setActualizeError(
        msg === "expired"
          ? "Данные тура устарели — нужен новый поиск с теми же параметрами."
          : "Не удалось актуализировать цену. Попробуйте через минуту.",
      );
    } finally {
      setActualizing(false);
    }
  };

  useEffect(() => {
    if (!card?.hotel_code) return;
    let cancelled = false;
    getHotelInfo(card.hotel_code).then((data) => {
      if (!cancelled) setHotelInfo(data);
    });
    return () => {
      cancelled = true;
    };
  }, [card?.hotel_code]);

  // Lazy-load flights only when tab opened.
  useEffect(() => {
    if (tab !== "flight") return;
    if (!card?.tour_id || flights !== null) return;
    setFlightsLoading(true);
    setFlightsError(null);
    getTourFlights(card.tour_id)
      .then((data) => {
        setFlights(data);
        // Если в карточке уже зафиксирован конкретный перелёт (агент нажал
        // «Зафиксировать конфигурацию»), подсвечиваем именно его, а не
        // is_default. Совпадение ищем по подписи: первый сегмент туда +
        // первый сегмент обратно (номер рейса/время/код аэропорта/дата).
        const sel = card.selected_flight;
        const list = data?.flights ?? [];
        const matchIdx = sel
          ? list.findIndex((f) => matchFlightOption(f, sel))
          : -1;
        if (matchIdx >= 0) {
          setSelectedIdx(matchIdx);
          return;
        }
        const defIdx = list.findIndex((f) => f.is_default);
        setSelectedIdx(defIdx >= 0 ? defIdx : 0);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        setFlightsError(msg.includes("expired") ? "expired" : "load_failed");
        setFlights({ flights: [] });
      })
      .finally(() => setFlightsLoading(false));
  }, [tab, card?.tour_id, card?.selected_flight, flights]);

  const images = useMemo(() => {
    if (!card) return [];
    const fromApi = hotelInfo?.images?.map(fixImageUrl).filter(Boolean) || [];
    const base = fixImageUrl(card.image_url);
    return Array.from(new Set([base, ...fromApi].filter(Boolean)));
  }, [card, hotelInfo]);

  const flightVariantsCount = flights?.flights?.length ?? 0;

  if (!card) return null;

  const description =
    hotelInfo?.description ||
    "Описание появится сразу после загрузки данных из TourVisor. В карточке — фото, услуги, питание, пляж и информация для детей.";

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-5 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 220, damping: 26 }}
          className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-[32px] bg-[#f7fafc] shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-white px-6 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="truncate">{card.country}</span>
                <span>·</span>
                <span className="truncate">{card.resort}</span>
                {card.operator ? (
                  <>
                    <span>·</span>
                    <span className="truncate">{card.operator}</span>
                  </>
                ) : null}
              </div>
              <h2 className="mt-1 truncate text-2xl font-bold text-slate-950">{card.hotel_name}</h2>
            </div>
            <button
              className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100"
              onClick={onClose}
              aria-label="Закрыть"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-100 bg-white px-6">
            {([
              { id: "hotel", label: "Отель", icon: Sparkles },
              { id: "flight", label: "Перелёт", icon: Plane },
            ] as const).map((t) => {
              const isActive = tab === t.id;
              const showCount = t.id === "flight" && flightVariantsCount > 0;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`relative -mb-px flex items-center gap-2 px-3 py-3 text-sm font-medium transition ${
                    isActive
                      ? "text-sky-600"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <t.icon className="h-4 w-4" />
                  {t.label}
                  {showCount ? (
                    <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600">
                      {flightVariantsCount}
                    </span>
                  ) : null}
                  {isActive ? (
                    <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-sky-500" />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            {tab === "hotel" ? (
              <div className="h-full overflow-y-auto p-6">
                <div className="grid grid-cols-[1.1fr_0.9fr] gap-6">
                  <div className="space-y-5">
                    <div className="grid h-[350px] grid-cols-[1.4fr_0.8fr] gap-3 overflow-hidden rounded-[28px]">
                      <button
                        className="group relative overflow-hidden bg-slate-200"
                        onClick={() => images.length && setGallery({ images, start: 0 })}
                      >
                        {images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={images[0]}
                            alt={card.hotel_name}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        ) : null}
                        <span className="absolute bottom-4 left-4 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white">
                          Смотреть фото
                        </span>
                      </button>
                      <div className="grid gap-3">
                        {(images.slice(1, 3).length ? images.slice(1, 3) : images.slice(0, 2)).map(
                          (image, index) => (
                            <button
                              key={`${image}-${index}`}
                              className="overflow-hidden bg-slate-200"
                              onClick={() => setGallery({ images, start: index + 1 })}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={image}
                                alt={`${card.hotel_name} ${index + 2}`}
                                className="h-full w-full object-cover transition duration-500 hover:scale-105"
                              />
                            </button>
                          ),
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-lg font-bold text-slate-950">
                          Почему стоит отправить клиенту
                        </h3>
                        <Badge className="bg-sky-600 text-white">AI рекомендация</Badge>
                      </div>
                      <p className="text-sm leading-relaxed text-slate-600">{description}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <FeatureBlock
                        icon={Waves}
                        title="Пляж"
                        content={hotelInfo?.beach || "1 линия; песчано-галечный пляж; шезлонги; зонтики"}
                      />
                      <FeatureBlock
                        icon={Baby}
                        title="Для детей"
                        content={
                          hotelInfo?.child ||
                          "детский клуб; детский бассейн; мини-диско; детское меню"
                        }
                      />
                      <FeatureBlock
                        icon={Bed}
                        title="Номера"
                        content={
                          hotelInfo?.roomtypes ||
                          card.room_type ||
                          "Standard Room; Family Room; Sea View"
                        }
                      />
                      <FeatureBlock
                        icon={Dumbbell}
                        title="Инфраструктура"
                        content={
                          hotelInfo?.services || "spa; бассейны; фитнес; аквапарк; анимация"
                        }
                      />
                      <FeatureBlock
                        icon={UtensilsCrossed}
                        title="Питание"
                        content={
                          hotelInfo?.mealtypes || card.meal_description || "Все включено"
                        }
                      />
                      <FeatureBlock
                        icon={Wifi}
                        title="Сервисы"
                        content={
                          hotelInfo?.servicefree ||
                          "Wi-Fi; пляжные полотенца; спорт; дневная анимация"
                        }
                      />
                    </div>

                    {(() => {
                      const lat = parseFloat(hotelInfo?.coordinates?.lat || "");
                      const lng = parseFloat(hotelInfo?.coordinates?.lon || "");
                      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
                        return null;
                      }
                      return (
                        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
                          <div className="mb-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                                <MapPin className="h-4 w-4" />
                              </span>
                              Расположение отеля
                            </div>
                            <div className="text-xs text-slate-500">
                              {card.resort}
                              {hotelInfo?.seadistance ? ` · ${hotelInfo.seadistance} до моря` : ""}
                            </div>
                          </div>
                          <HotelMap
                            lat={lat}
                            lng={lng}
                            hotelName={card.hotel_name}
                            stars={card.hotel_stars}
                            rating={card.hotel_rating}
                          />
                        </div>
                      );
                    })()}
                  </div>

                  <aside className="space-y-4">
                    <div className="rounded-[28px] border border-slate-100 bg-white p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-1 text-amber-400">
                            {Array.from({ length: Math.max(1, card.hotel_stars) }).map((_, index) => (
                              <Star key={index} className="h-4 w-4 fill-current" />
                            ))}
                          </div>
                          <div className="mt-2 text-sm text-slate-500">Рейтинг отеля</div>
                          <div className="text-2xl font-bold text-sky-600">{card.hotel_rating}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm text-slate-500">Стоимость тура</div>
                          <div className="text-3xl font-bold text-slate-950">
                            {formatPrice(card.price)}
                          </div>
                          <div className="text-xs text-slate-500">
                            {card.nights} ночей · {card.placement}
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                        <div className="rounded-2xl bg-slate-50 p-3">
                          <Calendar className="mb-2 h-4 w-4 text-sky-600" />
                          <div className="font-semibold">{card.date_from}</div>
                          <div className="text-xs text-slate-500">дата вылета</div>
                        </div>
                        <div className="rounded-2xl bg-slate-50 p-3">
                          <MapPin className="mb-2 h-4 w-4 text-sky-600" />
                          <div className="font-semibold">{card.departure_city}</div>
                          <div className="text-xs text-slate-500">город вылета</div>
                        </div>
                        <div className="rounded-2xl bg-slate-50 p-3">
                          <CheckCircle2 className="mb-2 h-4 w-4 text-emerald-600" />
                          <div className="font-semibold">
                            {card.hotel_status === 2 ? "Есть места" : "Под запрос"}
                          </div>
                          <div className="text-xs text-slate-500">статус отеля</div>
                        </div>
                        <div className="rounded-2xl bg-slate-50 p-3">
                          {card.selected_flight ? (
                            <>
                              <CheckCircle2 className="mb-2 h-4 w-4 text-emerald-600" />
                              <div className="font-semibold truncate">
                                {card.selected_flight.forward[0]?.airline ||
                                  "Выбран рейс"}
                              </div>
                              <div className="text-xs text-slate-500">
                                выбран рейс агентом
                              </div>
                            </>
                          ) : (
                            <>
                              <Clock className="mb-2 h-4 w-4 text-sky-600" />
                              <div className="font-semibold">
                                {card.night_flight ? "Ночной" : "Стандарт"}
                              </div>
                              <div className="text-xs text-slate-500">перелёт</div>
                            </>
                          )}
                        </div>
                      </div>

                      {card.selected_flight ? (
                        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span className="truncate">
                            {card.flight_summary ||
                              "Конфигурация перелёта зафиксирована"}
                          </span>
                        </div>
                      ) : null}

                      <button
                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#009af3] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1b68d2]"
                        onClick={() => setTab("flight")}
                      >
                        <Plane className="h-4 w-4" />
                        {card.selected_flight
                          ? "Открыть выбранный рейс"
                          : flightVariantsCount > 0
                          ? `Выбрать рейс · ${flightVariantsCount} вариантов`
                          : "Открыть варианты перелёта"}
                      </button>
                      {onActualize ? (
                        <button
                          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                          onClick={handleActualize}
                          disabled={actualizing}
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${actualizing ? "animate-spin" : ""}`}
                          />
                          {actualizing ? "Актуализирую..." : "Актуализировать цену"}
                        </button>
                      ) : null}
                      {actualizeError ? (
                        <p className="mt-2 text-xs text-rose-600">{actualizeError}</p>
                      ) : null}
                      {card.hotel_link ? (
                        <a
                          href={card.hotel_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
                        >
                          Открыть в Tourvisor
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      ) : null}
                    </div>
                  </aside>
                </div>
              </div>
            ) : (
              <div className="h-full p-6">
                <FlightTab
                  card={card}
                  flights={flights?.flights ?? null}
                  isLoading={flightsLoading}
                  error={flightsError}
                  selectedIdx={selectedIdx}
                  onSelectIdx={setSelectedIdx}
                  hideConfirm={!onSelectFlight}
                  onConfirm={() => {
                    const opt =
                      flights?.flights?.[selectedIdx] ||
                      flights?.flights?.[0] ||
                      null;
                    if (opt && onSelectFlight) {
                      onSelectFlight(card, opt);
                      onClose();
                    }
                  }}
                  onActualize={onActualize ? handleActualize : undefined}
                  actualizing={actualizing}
                />
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>

      <AnimatePresence>
        {gallery ? (
          <PhotoGallery
            images={gallery.images}
            startIndex={gallery.start}
            onClose={() => setGallery(null)}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
