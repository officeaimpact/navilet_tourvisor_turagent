"use client";

import { Sparkles } from "lucide-react";

interface AiCopilotButtonProps {
  onClick: () => void;
  isOpen?: boolean;
}

export function AiCopilotButton({ onClick, isOpen = false }: AiCopilotButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-2 rounded-sm bg-[#ff5b4f] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#f04438] active:scale-[0.99]"
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/18">
        <Sparkles className="h-4 w-4" />
      </span>
      {isOpen ? "Скрыть AI" : "AI подбор"}
    </button>
  );
}
