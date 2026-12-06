import { countCardsSentToday, DAILY_CARD_LIMIT } from "@/lib/daily-limit";
import { createSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json(
      { error: "Card storage is not configured yet." },
      { status: 500 },
    );
  }

  try {
    const sent = await countCardsSentToday(createSupabaseAdmin());
    return Response.json(
      { sent, limit: DAILY_CARD_LIMIT },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Unable to read today's letter count." },
      { status: 502 },
    );
  }
}
