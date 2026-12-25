// Compatibility endpoint. Only /api/diagnose may debit or settle reservations.
import { authenticate, settings } from "../_lib/diagnosisBudget.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body || !(await authenticate(body).catch(() => null))) {
    return Response.json(
      { ok: false, error: "LINE認証を確認してください。" },
      { status: 401 },
    );
  }
  const { userDay } = settings();
  return Response.json(
    { ok: true, limit: userDay || null, remaining: null, unlimited: !userDay },
    { headers: { "Cache-Control": "no-store" } },
  );
}
