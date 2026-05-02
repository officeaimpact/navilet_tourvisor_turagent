"use client";

import type React from "react";
import { useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import {
  Bell,
  ChevronDown,
  HelpCircle,
  Hotel,
  MapPin,
  Menu,
  Search,
  ShoppingCart,
  User,
} from "lucide-react";
import { AiCopilotButton } from "@/components/copilot/AiCopilotButton";
import { AiCopilotPanel } from "@/components/copilot/AiCopilotPanel";
import { TourCardComponent } from "@/components/cards/TourCard";
import { HotelDetailModal } from "@/components/detail/HotelDetailModal";
import type { TourCard } from "@/lib/types";

interface SearchForm {
  departure: string;
  country: string;
  dates: string;
  nights: string;
  tourists: string;
  stars: string;
  meal: string;
  budget: string;
  rating: string;
}

const initialForm: SearchForm = {
  departure: "Москва",
  country: "Турция",
  dates: "28 апр - 7 мая",
  nights: "6 - 14",
  tourists: "2 взрослых",
  stars: "4-5",
  meal: "Все включено",
  budget: "до 300 000 ₽",
  rating: "от 4.0",
};

const resorts = ["Любой курорт", "Аланья", "Анталья", "Белек", "Бодрум", "Болу", "Бурса", "Даламан"];
const hotels = ["07 GROUP HOTEL 3*", "10 KARAKOY ISTANBUL 5*", "10M2 HOTEL 2*", "11B ALACATI", "12 ROOMS"];
const operators = ["Все туроператоры", "Ambotis", "Anex", "Biblioglobus", "Coral", "Evropport", "FUN&SUN (TUI)", "ICS Travel Group"];

function TopNav() {
  return (
    <header className="h-[44px] bg-[#0282bb] text-white shadow-sm">
      <div className="mx-auto flex h-full max-w-[1180px] items-center gap-3 px-4">
        <div className="mr-3 text-xl font-bold tracking-tight">
          tour<span className="font-normal">visor</span>
        </div>
        <button className="flex h-8 w-8 items-center justify-center rounded bg-white/12">
          <Menu className="h-5 w-5" />
        </button>
        {["Поиск тура", "Обращения", "Заявки", "Платежи", "Подборки"].map((item, idx) => (
          <button
            key={item}
            className="relative h-full px-4 text-sm font-medium transition hover:bg-white/10"
          >
            {item}
            {idx === 1 && (
              <span className="ml-2 rounded-full bg-[#ff4254] px-1.5 py-0.5 text-[10px] text-white">
                4293
              </span>
            )}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-3">
          <Bell className="h-4 w-4" />
          <span className="rounded-full bg-[#ff4254] px-1.5 py-0.5 text-[10px]">4521</span>
          <HelpCircle className="h-4 w-4" />
          <Search className="h-4 w-4" />
          <div className="flex items-center gap-2 text-sm">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#49a4d2]">A</span>
            Александр
            <ChevronDown className="h-3 w-3" />
          </div>
        </div>
      </div>
    </header>
  );
}

function Field({
  icon,
  label,
  value,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex h-[58px] min-w-0 flex-1 flex-col justify-center border-r border-slate-200 bg-white px-4 ${
        highlight ? "ring-2 ring-sky-300 ring-inset" : ""
      }`}
    >
      <div className="flex items-center gap-1 text-[10px] uppercase text-slate-400">
        {icon}
        {label}
      </div>
      <div className="truncate text-sm font-bold text-slate-950">{value}</div>
    </div>
  );
}

function SelectBox({ label, value, wide }: { label: string; value?: string; wide?: boolean }) {
  return (
    <button
      className={`${
        wide ? "min-w-[220px]" : "min-w-[150px]"
      } flex h-10 items-center justify-between rounded-sm border border-slate-200 bg-white px-3 text-left text-xs text-slate-500 shadow-sm`}
    >
      <span>{value || label}</span>
      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
    </button>
  );
}

function CheckboxList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="h-[138px] rounded-sm border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
        <input type="checkbox" defaultChecked className="h-3.5 w-3.5 accent-[#0282bb]" />
        {title}
      </div>
      <div className="space-y-1.5 overflow-hidden">
        {items.slice(1).map((item) => (
          <label key={item} className="flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-2">
              <input type="checkbox" className="h-3.5 w-3.5" />
              {item}
            </span>
            <span className="text-slate-300">+</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export default function Home() {
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [form] = useState<SearchForm>(initialForm);
  const [cards, setCards] = useState<TourCard[]>([]);
  const [selectedCard, setSelectedCard] = useState<TourCard | null>(null);
  const highlighted = useMemo(() => new Set<keyof SearchForm>(), []);

  const tabs = useMemo(
    () => ["Поиск тура", "Лента горящих туров", "Расписание рейсов", "Горящие", "Минимальные цены"],
    []
  );

  return (
    <main className="min-h-screen bg-[#f7f9fb] text-slate-900">
      <TopNav />

      <section className="mx-auto max-w-[930px] px-4 py-8">
        <div className="mb-5 flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-slate-800">Подбор тура</h1>
          <button className="flex items-center gap-2 text-sm text-[#0282bb]">
            <Menu className="h-4 w-4" />
            Мои подборки
          </button>
        </div>

        <div className="mb-8 flex flex-wrap items-center gap-2">
          {tabs.map((tab, idx) => (
            <button
              key={tab}
              className={`h-10 rounded-sm px-4 text-sm shadow-sm ${
                idx === 0 ? "bg-[#0282bb] text-white" : "bg-white text-slate-600"
              }`}
            >
              {tab}
            </button>
          ))}
          <button className="ml-auto flex h-10 items-center gap-2 rounded-sm bg-white px-4 text-sm text-slate-600 shadow-sm">
            Подборка туров
            <ShoppingCart className="h-4 w-4 text-[#0282bb]" />
            <span className="rounded-full bg-[#ff4254] px-1 text-[10px] text-white">0</span>
          </button>
        </div>

        <div className="rounded-[3px] bg-[#0282bb] p-[14px] shadow-sm">
          <div className="mb-3 flex items-center gap-4 text-sm text-white">
            <label className="flex items-center gap-2">
              <input type="radio" defaultChecked className="accent-white" />
              Туры с перелетом
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" className="accent-white" />
              Отели
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" className="accent-white" />
              Горящие
            </label>
          </div>

          <div className="flex overflow-hidden rounded-sm">
            <Field icon={<MapPin className="h-3 w-3" />} label="Город вылета" value={form.departure} highlight={highlighted.has("departure")} />
            <Field icon={<MapPin className="h-3 w-3" />} label="Страна" value={form.country} highlight={highlighted.has("country")} />
            <Field icon={<span className="text-xs">▣</span>} label="Даты вылета" value={form.dates} highlight={highlighted.has("dates")} />
            <Field icon={<span className="text-xs">◷</span>} label="Ночей" value={form.nights} highlight={highlighted.has("nights")} />
            <Field icon={<User className="h-3 w-3" />} label="Туристы" value={form.tourists} highlight={highlighted.has("tourists")} />
          </div>

          <div className="mt-4 grid grid-cols-[170px_1fr_165px] gap-4">
            <div className="space-y-3">
              <SelectBox label="Класс отеля" value={form.stars ? `${form.stars} ★★★★★` : undefined} />
              <CheckboxList title="Любой курорт" items={resorts} />
              <SelectBox label="Бюджет (РУБ)" value={form.budget} />
            </div>

            <div className="space-y-3">
              <div className="flex gap-3">
                <SelectBox label="Тип отеля" />
                <SelectBox label="Питание" value={form.meal} />
                <SelectBox label="Рейтинг" value={form.rating} />
                <SelectBox label="Расширенные фильтры" wide />
              </div>
              <div className="h-[138px] rounded-sm border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-xs text-slate-400">
                  <Search className="h-4 w-4 text-slate-500" />
                  ВВЕДИТЕ НАЗВАНИЕ ОТЕЛЯ
                  <Hotel className="ml-auto h-4 w-4" />
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {hotels.map((item) => (
                    <label key={item} className="flex items-center gap-2 text-xs text-slate-500">
                      <input type="checkbox" className="h-3.5 w-3.5" />
                      {item}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-3">
                <SelectBox label="Только чартер" />
                <label className="flex h-10 flex-1 items-center justify-between rounded-sm border border-slate-200 bg-white px-3 text-xs text-slate-500 shadow-sm">
                  Гарантия мест в отеле
                  <input type="checkbox" />
                </label>
              </div>
            </div>

            <div className="space-y-3">
              <CheckboxList title="Все туроператоры" items={operators} />
              <div className="grid grid-cols-1 gap-3">
                <button className="h-12 rounded-sm bg-[#ff5b4f] text-sm font-semibold text-white shadow-sm transition hover:bg-[#f04438]">
                  Найти туры
                </button>
              </div>
            </div>
          </div>
        </div>

        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">Результаты подбора</h2>
              <p className="text-sm text-slate-500">
                {cards.length
                  ? "Карточки пришли из AI Copilot и готовы для подборки."
                  : "Пока выдача пустая. Откройте AI подбор и запустите поиск."}
              </p>
            </div>
            {cards.length ? (
              <div className="flex items-center gap-2">
                <div className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                  {cards.length} вариантов
                </div>
                <button
                  type="button"
                  onClick={() => setCards([])}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  title="Убрать выдачу с правой панели — диалог в чате не сбрасывается."
                >
                  Очистить выдачу
                </button>
              </div>
            ) : null}
          </div>
          <div className="space-y-3">
            {cards.map((card) => (
              <TourCardComponent
                key={card.tour_id}
                card={card}
                onDetails={setSelectedCard}
              />
            ))}
          </div>
        </section>
      </section>

      <div className="fixed right-6 top-[92px] z-40">
        <AiCopilotButton onClick={() => setIsCopilotOpen(true)} isOpen={isCopilotOpen} />
      </div>

      <AiCopilotPanel
        open={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        onCards={setCards}
      />

      <AnimatePresence>
        {selectedCard ? (
          <HotelDetailModal card={selectedCard} onClose={() => setSelectedCard(null)} />
        ) : null}
      </AnimatePresence>
    </main>
  );
}
