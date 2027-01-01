import { logDiagnosis } from "../_lib/diagnosisLog.js";
import { recommend, render, recordFailure } from "../_lib/diagnosisEngine.js";
import knowledge from "../../../data/vehicle-knowledge.json" with { type: "json" };
import comparison from "../../../data/comparison.json" with { type: "json" };
import inventory from "../../../data/inventory.json" with { type: "json" };
import { randomUUID, createHash } from "node:crypto";
import { diagnosisRows as cars, match } from "../_lib/vehicleMatcher.js";
import { settings, authenticate, reserve } from "../_lib/diagnosisBudget.js";

export const runtime = "nodejs";
export const maxDuration = 120;
const revision =
  "mlit-compare6-" +
  createHash("sha256")
    .update(JSON.stringify([cars, comparison, knowledge, inventory.updatedAt, settings({}).model]))
    .digest("hex")
    .slice(0, 12);
const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(request) {
  const start = Date.now(),
    config = settings();
  const meter = {
    id: randomUUID(),
    revision,
    mode: config.calls,
    calls: 0,
    input: 0,
    cached: 0,
    output: 0,
    nanoUSD: 0,
    uncertain: false,
  };
  const audit = {};
  let ticket, response;
  try {
    const body = await request.json().catch(() => null);
    const input = body?.diagnosisInput;
    if (
      !Number.isInteger(input?.requiredSeats) ||
      input.requiredSeats < 1 ||
      input.requiredSeats > 10 ||
      JSON.stringify(body).length > 50000
    )
      return reply({ error: "回答内容を確認してください。" }, 400);
    const user = await authenticate(body);
    if (!user) return reply({ error: "LINEからもう一度開いてください。" }, 401);
    if (
      (input.desired?.weightedPreferences != null &&
        !Array.isArray(input.desired.weightedPreferences)) ||
      (input.avoid?.conditions != null &&
        !Array.isArray(input.avoid.conditions))
    )
      return reply({ error: "回答の形式を確認してください。" }, 400);
    const answers = {
      ...input,
      desired: {
        ...input.desired,
        weightedPreferences: input.desired?.weightedPreferences?.map((p) => ({
          label: p?.label,
        })),
      },
    };
    const baseline = match(answers, {}, cars, audit);
    audit.answers = answers;
    audit.baseline = baseline;
    meter.seats = input.requiredSeats;
    meter.families = baseline.candidates.length;
    meter.exclusions = baseline.reasons;
    if (!baseline.candidates.length)
      return reply(
        {
          error:
            "必須条件を確認できた候補がありません。未確認の仕様もあるため、スタッフにご相談ください。",
        },
        422,
      );
    ticket = await reserve(user, answers, revision, config).catch(() => ({
      status: "unavailable",
    }));
    meter.status = ticket.status;
    if (ticket.local) meter.deduplication = "instance";
    if (ticket.status === "cached") return reply(ticket.response);
    if (ticket.status === "busy")
      return reply(
        { error: "同じ診断を処理中です。少しお待ちください。" },
        409,
      );
    if (ticket.status === "ok") {
      try {
        response = await recommend(answers, baseline, config, meter);
      } catch (error) {
        recordFailure(meter, error);
        meter.status = "advisor_failed";
      }
    }
    response ??= render(baseline.candidates, null, answers);
    response.checks.revision = revision;
    const softAvoid = (
      input.avoid?.none ? [] : input.avoid?.conditions || []
    ).filter((x) =>
      [
        "大きい車",
        "小さい車",
        "車高が高い車",
        "車高が低い車",
        "商用車っぽい車",
        "カスタム系",
      ].includes(x),
    );
    if (softAvoid.length)
      response.result.overview +=
        " 回避希望の「" +
        softAvoid.join("・") +
        "」に該当しないかは、実車でご確認ください。";
    meter.result = response.result.mode;
    response.checks.diagnosisId = meter.id;
    meter.selected = response.result.recommendations.map((x) => x.model);
    return reply(response);
  } catch {
    return reply(
      { error: "接続と回答内容を確認して再度お試しください。" },
      503,
    );
  } finally {
    if (ticket?.status === "ok")
      await ticket
        .finish(meter.uncertain ? null : meter.nanoUSD, response)
        .catch(() => {
          meter.settlement = "held";
        });
    logDiagnosis(meter, start, config, audit,
      ticket?.status === "cached" ? ticket.response : response);
  }
}

