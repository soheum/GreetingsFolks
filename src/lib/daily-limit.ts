import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const DAILY_CARD_LIMIT = 10;

export const DAILY_LIMIT_REACHED_MESSAGE =
  "오늘 보낼 수 있는 편지 10통을 모두 보냈습니다.";

/** Midnight-to-midnight in Asia/Seoul (UTC+9, no daylight saving). */
export function seoulDayRange(now = new Date()) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const start = new Date(`${day}T00:00:00+09:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  };
}

export async function countCardsSentToday(supabase: SupabaseClient) {
  const { start, end } = seoulDayRange();
  const { count, error } = await supabase
    .from("sent_cards")
    .select("*", { count: "exact", head: true })
    .gte("created_at", start)
    .lt("created_at", end);

  if (error) {
    throw error;
  }

  return count ?? 0;
}
