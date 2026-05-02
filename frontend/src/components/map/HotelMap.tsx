"use client";

import { useEffect, useRef, useState } from "react";
import type * as LeafletType from "leaflet";
import { MapPin, Maximize2, Minimize2, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Карта расположения отеля. Используем Leaflet + OpenStreetMap (без ключей,
 * без CSP-ограничений). Адаптировано из `naviletai/components/map/HotelMap.tsx`,
 * только режим «один отель» (singleHotel), потому что внутри `HotelDetailModal`
 * мы всегда показываем один объект.
 *
 * Особенности реализации:
 * - Динамический импорт `leaflet` — пакет требует window и не работает на сервере.
 *   В Next.js 15+ это безопасно делать в `useEffect`; SSR-страницы продолжают
 *   рендериться без падения.
 * - Иконка маркера — DivIcon с inline-стилями, чтобы не тащить дефолтные PNG
 *   (они грузятся по абсолютным URL и часто блокируются adblock'ом).
 * - Кнопка «Развернуть» — fullscreen overlay, потому что в маленькой плитке
 *   карта плохо читаема.
 */
interface HotelMapProps {
  lat: number;
  lng: number;
  hotelName: string;
  stars: number;
  rating?: string;
  className?: string;
}

export function HotelMap({
  lat,
  lng,
  hotelName,
  stars,
  rating,
  className,
}: HotelMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletType.Map | null>(null);
  const [L, setL] = useState<typeof import("leaflet") | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      if (cancelled) return;
      // ESM/CJS interop: иногда модуль приходит под `default`, иногда напрямую.
      const lib = (mod.default ?? mod) as typeof import("leaflet");
      setL(lib);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!L || !containerRef.current) return;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
      return;
    }

    // Полностью пересоздаём карту при каждом изменении координат / расширения,
    // потому что Leaflet хранит DOM-узлы и при ре-маунте контейнера ломается.
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: false,
    }).setView([lat, lng], 14);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://openstreetmap.org">OSM</a>',
      maxZoom: 19,
    }).addTo(map);

    const safeStars = Math.max(1, Math.min(5, stars || 0));
    const ratingHtml = rating
      ? `<div style="font-size:11px;color:#0c5fbf;font-weight:700;">★ ${rating}</div>`
      : "";

    const icon = L.divIcon({
      className: "tv-hotel-marker",
      html: `<div style="
        background:#009af3;color:white;padding:6px 10px;border-radius:14px;
        font-size:12px;font-weight:700;white-space:nowrap;
        box-shadow:0 4px 14px rgba(0,154,243,0.45);border:2px solid white;
        display:flex;align-items:center;gap:4px;
      ">
        <span>📍</span>
        <span>${"★".repeat(safeStars)}</span>
      </div>`,
      iconSize: [0, 0],
      iconAnchor: [40, 22],
    });

    const marker = L.marker([lat, lng], { icon }).addTo(map);
    marker.bindPopup(`
      <div style="min-width:180px;font-family:system-ui,-apple-system,sans-serif;">
        <div style="font-weight:700;font-size:13px;color:#0f172a;line-height:1.3;">
          ${escapeHtml(hotelName)}
        </div>
        <div style="font-size:11px;color:#64748b;margin-top:2px;">
          ${"★".repeat(safeStars)}
        </div>
        ${ratingHtml}
      </div>
    `, { maxWidth: 240 });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [L, lat, lng, hotelName, stars, rating, expanded]);

  // При смене размера контейнера (раскрытие на весь экран) Leaflet не
  // пересчитывает viewport автоматически — даём ему пинок.
  useEffect(() => {
    if (!mapRef.current) return;
    const t = setTimeout(() => mapRef.current?.invalidateSize(), 280);
    return () => clearTimeout(t);
  }, [expanded]);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null;
  }

  if (!L) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-2xl border border-slate-100 bg-slate-50 text-xs text-slate-500",
          className,
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 animate-pulse" />
          Загружаю карту...
        </span>
      </div>
    );
  }

  return (
    <>
      {expanded ? (
        <div
          className="fixed inset-0 z-[200] bg-slate-950/55 backdrop-blur-sm"
          onClick={() => setExpanded(false)}
        />
      ) : null}
      <div
        className={cn(
          "relative overflow-hidden rounded-2xl border border-slate-100 shadow-sm",
          expanded ? "fixed inset-6 z-[201] h-[calc(100vh-3rem)]" : "h-[260px]",
          className,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div ref={containerRef} className="h-full w-full" />
        <button
          onClick={() => setExpanded((v) => !v)}
          title={expanded ? "Свернуть" : "Развернуть карту"}
          className="absolute right-3 top-3 z-[400] inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-sky-50 hover:text-sky-700"
        >
          {expanded ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>
        {expanded ? (
          <button
            onClick={() => setExpanded(false)}
            className="absolute left-3 top-3 z-[400] inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-rose-50 hover:text-rose-700"
            title="Закрыть"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </>
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
