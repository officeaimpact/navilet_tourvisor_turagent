"use client";

import { TourCard as TourCardType, CardFlag } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertTriangle, CheckCircle2, Heart, Plane, Star } from "lucide-react";
import {
  formatPrice,
  formatPricePerNight,
  getRatingLabel,
  getFlightStatusLabel,
  getHotelStatusLabel,
} from "@/lib/format";
import { fixImageUrl } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useState } from "react";

const FLAG_BADGE_STYLES: Record<CardFlag["severity"], string> = {
  info: "bg-slate-100 text-slate-600 border border-slate-200",
  warning: "bg-amber-50 text-amber-700 border border-amber-200",
  risk: "bg-rose-50 text-rose-700 border border-rose-200",
};

const FLAG_PRIORITY: Record<CardFlag["severity"], number> = {
  risk: 0,
  warning: 1,
  info: 2,
};

const FLAG_BADGE_STYLES: Record<CardFlag["severity"], string> = {
  info: "bg-slate-100 text-slate-600 border border-slate-200",
  warning: "bg-amber-50 text-amber-700 border border-amber-200",
  risk: "bg-rose-50 text-rose-700 border border-rose-200",
};

const FLAG_PRIORITY: Record<CardFlag["severity"], number> = {
  risk: 0,
  warning: 1,
  info: 2,
};

interface TourCardProps {
  card: TourCardType;
  onDetails?: (card: TourCardType) => void;
  onFavorite?: (card: TourCardType) => void;
  isFavorited?: boolean;
}

  const flags: CardFlag[] = Array.isArray(card.flags) ? card.flags : [];
  const sortedFlags = [...flags].sort(
    (a, b) => FLAG_PRIORITY[a.severity] - FLAG_PRIORITY[b.severity]
  );
  const flagsForBadges = sortedFlags.slice(0, 3);
  const seriousFlags = sortedFlags.filter(
    (f) => f.severity === "warning" || f.severity === "risk"
  );

export function TourCardComponent({
  card,
  onDetails,
  onFavorite,
  isFavorited = false,
}: TourCardProps) {
  const flightWarning = getFlightStatusLabel(card.flight_status ?? 0);
  const hotelStatus = getHotelStatusLabel(card.hotel_status ?? 0);
  const priceLabel = card.price_per_person ? "за человека" : "";
  const imgSrc = fixImageUrl(card.image_url);
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className="group flex gap-4 p-4 rounded-xl border border-border bg-card
                 hover:shadow-lg hover:-translate-y-0.5
                 transition-all duration-200 cursor-pointer"
      onClick={() => onDetails?.(card)}
    >
      {/* Hotel Photo */}
      <div className="w-40 h-28 rounded-lg shrink-0 overflow-hidden relative">
        {imgSrc && !imgError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgSrc}
            alt={card.hotel_name}
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover
                       group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-brand-light to-brand/20 flex items-center justify-center">
            <span className="text-3xl">🏨</span>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-sm leading-tight">
              {card.hotel_name} {card.hotel_stars}
              <Star className="inline h-3 w-3 ml-0.5 text-amber-400 fill-amber-400" />
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {card.resort} · {card.country}
              {card.sea_distance && ` · ${card.sea_distance} до пляжа`}
            </p>
          </div>

          {/* Rating */}
          <div className="text-right shrink-0">
            <span className="text-xs text-muted-foreground">
              {getRatingLabel(card.hotel_rating)}
            </span>
            <div className="text-sm font-bold text-brand">
              {card.hotel_rating}
            </div>
          </div>
        </div>

        {/* Badges */}
        <div className="flex flex-wrap gap-1 mt-2">
          {card.meal_description && (
            <Badge variant="secondary" className="text-[10px]">
              {card.meal_description}
            </Badge>
          )}
          {card.is_hot_tour && (
            <Badge className="bg-red-500 text-white text-[10px]">
              Горящий тур
            </Badge>
          )}
          {card.on_request && (
            <Badge variant="outline" className="text-[10px]">
              Под запрос
            </Badge>
          )}
          {card.promo && (
            <Badge className="bg-green-500 text-white text-[10px]">
              Промо
            </Badge>
          )}
          {(card.night_flight ?? 0) > 0 && (
            <Badge variant="outline" className="text-[10px]">
              Ночной перелёт
            </Badge>
          )}
          {flightWarning && (
            <Badge variant="destructive" className="text-[10px]">
              {flightWarning}
            </Badge>
          {flagsForBadges.map((flag) => (
            <span
              key={`${flag.type}-${flag.label}`}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium leading-none",
                FLAG_BADGE_STYLES[flag.severity]
              )}
              title={flag.label}
            >
              {flag.severity !== "info" && (
                <AlertTriangle className="h-2.5 w-2.5" />
              )}
              {flag.label}
            </span>
          ))}
          )}
          {hotelStatus && (
            <Badge
              variant={(card.hotel_status ?? 0) === 2 ? "default" : "outline"}
              className={cn(
                "text-[10px]",
                card.hotel_status === 2 && "bg-green-500 text-white"
              )}
            >
              {hotelStatus}
            </Badge>
          )}
        </div>

        {/* Price & Actions */}
        <div className="flex items-end justify-between mt-3">
          <div>
            {card.is_hot_tour && card.old_price && (
              <span className="text-xs text-muted-foreground line-through mr-2">
                {formatPrice(card.old_price)}
              </span>
            )}
            <span className="font-bold text-lg">
              от {formatPrice(card.price)}
            </span>
            {priceLabel && (
              <span className="text-xs text-muted-foreground ml-1">
                {priceLabel}
              </span>
            )}
            <p className="text-xs text-muted-foreground">
              {card.nights} ночей · {formatPricePerNight(card.price, card.nights)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={(e) => { e.stopPropagation(); onFavorite?.(card); }}
              className="p-1.5 hover:text-red-500 transition-colors"
            >
              <Heart
                className={cn(
                  "h-5 w-5 transition-all",
                  isFavorited
                    ? "fill-red-500 text-red-500 scale-110"
                    : "text-muted-foreground"
                )}
              />
            </button>
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => { e.stopPropagation(); onDetails?.(card); }}
              className="border-brand text-brand hover:bg-brand hover:text-white transition-all"
            >
              Подробнее
            </Button>
          </div>
        </div>

        {card._warning && (

        {seriousFlags.length > 0 && (
          <div className="mt-2 rounded-lg border border-amber-100 bg-amber-50/60 px-2.5 py-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">
              На что обратить внимание
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-amber-800">
              {seriousFlags.slice(0, 3).map((f) => f.label).join(" · ")}
            </p>
          </div>
        )}
          <p className="text-xs text-amber-600 mt-2">{card._warning}</p>
        )}

        {card.selected_flight ? (
          <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <Plane className="h-3 w-3" />
            <span className="truncate">
              {card.flight_summary || "Конфигурация перелёта зафиксирована"}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
