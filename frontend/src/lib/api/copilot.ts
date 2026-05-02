import type { TourCard } from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8080";

export type CopilotIntent =
  | "new_search"
  | "refine"
  | "hotel_info"
  | "hot_tours"
  | "client_message"
  | "comparison"
  | "consultation"
  | "cascade_block"
  | "llm_error"
  | null;

export interface CopilotResponse {
  reply: string;
  conversation_id: string;
  tour_cards: TourCard[];
  tool_trace?: string[];
  source?:
    | "tourvisor_api"
    | "agent"
    | "hotel_info"
    | "cascade_block"
    | "missing_llm"
    | "llm_error"
    | "local_demo_fallback";
  /**
   * Намерение текущего хода. UI использует только для чипа в bubble.
   * Для логики «когда показывать карточки» смотрим на длину tour_cards.
   */
  turn_intent?: CopilotIntent;
  /** Слоты, выцепленные backend regex-ами из истории сообщений. */
  slots_collected?: Record<string, string>;
  /** Если backend заблокировал search_tours — какой первый недостающий слот. */
  cascade_missing?: string | null;
  /** Готовый «один вопрос» к агенту, который backend подсказывает LLM. */
  cascade_nudge?: string | null;
}

export async function sendCopilotMessage(
  message: string,
  conversationId?: string
): Promise<CopilotResponse> {
  const res = await fetch(`${API_BASE}/api/copilot/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversation_id: conversationId }),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.error || `Copilot API error: ${res.status}`);
  }

  return res.json();
}

export async function resetCopilotSession(conversationId: string): Promise<void> {
  await fetch(`${API_BASE}/api/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversation_id: conversationId }),
  });
}

export async function fetchCopilotHealth(): Promise<{
  status: string;
  llm_configured?: boolean;
  tourvisor_configured?: boolean;
  model?: string;
  sessions?: number;
}> {
  const res = await fetch(`${API_BASE}/api/health`);
  return res.json();
}
