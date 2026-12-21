// Imported only by the temporary Preview entry point, never by the normal app.
import { verify } from "node:crypto";
import { settings, quote } from "../app/api/_lib/diagnosisBudget.js";
import { recommend, transport } from "../app/api/_lib/diagnosisEngine.js";
import { cars, match } from "../app/api/_lib/vehicleMatcher.js";

const scenarios = [
  [
    4,
    "普通車 セダン",
    ["4WD", "乗り心地が良い"],
    "マークX",
    "古くなった",
    "夫婦と高校生2人。雪の多い地域で毎日通勤。220系クラウン希望、4WD必須。遠出も重視。",
    ["高校生", "30〜49歳"],
    "40〜49歳",
  ],
  [
    7,
    "普通車 ミニバン",
    ["スライドドア", "室内が広い"],
    "フィット",
    "乗る人数が変わった",
    "夫婦と幼児2人、祖父母で普段6人、親族を含め最大7人乗車。駐車場が狭く、送迎のためスライドドア必須。",
    ["2歳", "5歳", "60〜69歳"],
    "30〜39歳",
  ],
  [
    4,
    null,
    ["運転しやすい", "荷室が広い"],
    "ヴィッツ",
    "荷物が積みにくい",
    "夫婦と小学生2人。平日は買い物、週末は家族でキャンプ。車種は問わず比較したい。",
    ["小学生（年齢未指定）"],
    "30〜39歳",
  ],
  [
    4,
    "軽自動車 スライドドア",
    ["運転しやすい", "スライドドア"],
    "ノア",
    "大きすぎる",
    "狭い住宅街で保育園へ毎日送迎。夫婦と子ども2人。週末の遠出は残す車を使う。",
    ["1歳", "4歳"],
    "30〜39歳",
    "フォレスター",
  ],
  [
    4,
    "普通車 EV・HV",
    ["静粛性が高い"],
    "プリウス",
    "古くなった",
    "夫婦と子ども2人。自宅に200V充電設備あり。平日往復40km、月1回片道300km。EVとPHEVを比較したい。",
    ["中学生", "高校生"],
    "40〜49歳",
  ],
  [
    2,
    "軽自動車 トラック",
    ["4WD"],
    "キャリイ",
    "故障・不具合",
    "夫婦で農作業。ぬかるむ畑に入るため4WD必須。収穫物を運びたい。普段の買い物は残す車を使う。",
    ["60〜69歳"],
    "60〜69歳",
    "アクア",
  ],
  [
    4,
    null,
    ["燃費が良い", "運転しやすい"],
    "アルファード",
    "維持費が高い",
    "予算は150万円以内。夫婦と子ども2人。残すワゴンRは通勤用。週末の買い物と帰省を新しい車に任せたい。",
    ["8歳", "10歳", "30〜49歳"],
    "40〜49歳",
    "ワゴンR",
  ],
];
export function answers(index) {
  const [
    requiredSeats,
    type,
    prefs,
    model,
    reason,
    otherRequest,
    passengerAges,
    driver,
    keep,
  ] = scenarios[index];
  const replacementTarget = {
    id: "car-1",
    mainDriver: "",
    model,
    bodyType: ["マークX", "プリウス"].includes(model)
      ? "普通車 セダン"
      : ["ノア", "アルファード"].includes(model)
        ? "普通車 ミニバン"
        : model === "キャリイ"
          ? "軽自動車 トラック"
          : "普通車 コンパクトカー",
  };
  const retainedCars = keep
    ? [
        {
          id: "car-2",
          mainDriver: "",
          model: keep,
          bodyType:
            keep === "ワゴンR"
              ? "軽自動車 スタンダード"
              : keep === "アクア"
                ? "普通車 コンパクトカー"
                : "普通車 SUV",
        },
      ]
    : [];
  const avoid =
    index === 0
      ? {
          none: false,
          manufacturers: ["BMW"],
          models: ["BRZ"],
          typeKeys: [],
          conditions: [],
          reason: "今回は国産セダン希望",
        }
      : {
          none: true,
          manufacturers: [],
          models: [],
          conditions: [],
          typeKeys: [],
        };
  const maximumPassengersLabel =
    requiredSeats === 7 ? "6〜7人" : requiredSeats === 2 ? "1〜2人" : "3〜4人";
  const typeKeys = [type ?? "特にこだわらない"];
  const weights = {
    "4WD": 80,
    乗り心地が良い: 90,
    スライドドア: 95,
    室内が広い: 85,
    運転しやすい: 90,
    荷室が広い: 75,
    静粛性が高い: 85,
    燃費が良い: 70,
  };
  avoid.manufacturerReason = avoid.reason ?? "";
  avoid.modelReason = "";
  avoid.reason = avoid.none
    ? ""
    : "避けたいメーカーの理由：" + avoid.manufacturerReason;
  return {
    requiredSeats,
    maximumPassengersLabel,
    driverAges: [driver],
    passengerAges,
    household: {
      hasOwnedCars: true,
      purchasePlan: "乗り換え",
      replacementTarget,
      ownedCars: [replacementTarget, ...retainedCars],
      retainedCars,
      replacementReasons: [reason],
      replacementReasonMemo: otherRequest,
    },
    avoid,
    desired: {
      typeKeys,
      manufacturers: [],
      weightedPreferences: prefs.map((label) => ({
        label,
        weight: weights[label],
      })),
    },
    otherRequest,
    answerSummary: [
      ["最大乗車人数", maximumPassengersLabel],
      ["運転する人", driver],
      ["一緒に乗る人", passengerAges.join("、")],
      [
        "世帯の所有車",
        [replacementTarget, ...retainedCars]
          .map((c) => c.model + "／" + c.bodyType)
          .join("、"),
      ],
      ["今回の購入", [model, reason, otherRequest].join("／")],
      ["気になる車", "タイプ：" + typeKeys[0] + "／条件：" + prefs.join("、")],
      [
        "避けたい車",
        avoid.none
          ? "特になし"
          : "メーカー：BMW／メーカーを避けたい理由：" +
            avoid.manufacturerReason +
            "／車種：BRZ",
      ],
      ["その他", otherRequest],
    ].map(([label, value]) => ({ label, value })),
  };
}
// Trial only. Keep factual manufacturer/MLIT tuples. Never transfer a
// representative catalog door result or a door inferred from body class.
export const trialRows = cars
  .filter((c) => !c.source.url.includes("carsensor.net"))
  .map((c) => {
    // Both manufacturer specification PDFs include the chassis and rear sliding doors.
    if (
      (c.model === "エブリイ" &&
        c.code === "5BD-DA18V" &&
        c.source.url.startsWith("https://www.suzuki.co.jp/")) ||
      (c.model === "クリッパーバン" &&
        c.code === "5BD-DR18V" &&
        c.source.url.startsWith("https://www-asia.nissan-cdn.net/"))
    )
      return { ...c, slide: true, doorSource: undefined };
    if (
      c.generation &&
      c.doorSource &&
      !c.doorSource.url.includes("carsensor.net")
    )
      return c;
    const {
      doorScope,
      doorSource,
      generation,
      productionPeriod,
      salesPeriod,
      ...row
    } = c;
    return {
      ...row,
      slide: null,
      tags: c.tags.map((t) => (t === "軽自動車 スライドドア" ? "軽自動車" : t)),
    };
  });
export const trialKey = "cartopia:preview:luna:100c6f5:7x2:v1";
const limits = {
  yen: 100,
  fx: 180,
  tax: 1.1,
  buffer: 1.05,
  nanoUSD: 150000000,
  analysisInput: 8000,
};
function configFor(calls) {
  return { ...settings({}), calls, analysisInput: limits.analysisInput };
}
export function trialPlan() {
  const amounts = [1, 2].map((mode) =>
    quote(configFor(mode), limits.analysisInput),
  );
  const total = scenarios.length * (amounts[0] + amounts[1]);
  const yen = (limits.nanoUSD / 1e9) * limits.fx * limits.tax * limits.buffer;
  if (
    !Number.isSafeInteger(total) ||
    total > limits.nanoUSD ||
    yen > limits.yen
  )
    throw Error("BUDGET");
  return { amounts, total, yen };
}
// One private, shared, durable ledger for the entire campaign, not per instance.
// Explicit provisioning required. No expiry, no refunds and no reset on failure.
export const claimLua = `
local k=KEYS[1]
if #KEYS~=1 or k~='${trialKey}' or #ARGV~=3 or not string.match(ARGV[3],'^dpl_[%w_-]+$') then return 0 end
if redis.call('hget',k,'armed')~=ARGV[3] or redis.call('ttl',k)~=-1 then return 0 end
local i=tonumber(ARGV[1])
local mode=tonumber(ARGV[2])
if not i or i~=math.floor(i) or i<0 or i>=7 or (mode~=1 and mode~=2) then return 0 end
local slot=i..':'..mode
local cost=mode==1 and ${trialPlan().amounts[0]} or ${trialPlan().amounts[1]}
if redis.call('hexists',k,slot)==1 then return 0 end
local function count(field) return tonumber(redis.call('hget',k,field) or '0') end
if count('calls')+mode>21 or count('runs')>=14 or count('spent')+cost>${limits.nanoUSD} then return 0 end
local runs=count('runs')+1
redis.call('hset',k,slot,1,'calls',count('calls')+mode,'runs',runs,'spent',count('spent')+cost,'armed',runs==14 and 'closed' or ARGV[3])
return 1`;
export async function runSlot(
  index,
  mode,
  { authorize, claim, send } = {},
  runtime = process.env.VERCEL_ENV,
) {
  if (
    runtime !== "preview" ||
    process.env.VERCEL_ENV === "production" ||
    typeof send !== "function" ||
    typeof claim !== "function" ||
    typeof authorize !== "function" ||
    (await authorize()) !== true
  )
    throw Error("LOCKED");
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= 7 ||
    ![1, 2].includes(mode)
  )
    throw Error("SLOT");
  const config = configFor(mode),
    plan = trialPlan(),
    input = answers(index),
    baseline = match(input, {}, trialRows);
  if (
    !baseline.candidates.length ||
    (await claim(claimLua, trialKey, index, mode)) !== 1
  )
    throw Error("BLOCKED");
  const meter = { calls: 0 },
    start = Date.now(),
    trace = [];
  let response;
  try {
    response = await recommend(
      input,
      baseline,
      config,
      meter,
      async (c, body, signal, meta) => {
        const payload = JSON.parse(body.input);
        trace.push({
          ...meta,
          profile: payload.profile,
          options: payload.options?.map(([, maker, model]) => [maker, model]),
        });
        return send(c, body, signal, meta);
      },
      trialRows,
    );
  } catch {
    meter.failed = true;
  }
  return {
    index,
    mode,
    input,
    trace,
    meter,
    reserved: plan.amounts[mode - 1],
    eligible: baseline.candidates.length,
    exclusions: baseline.reasons,
    response,
    ms: Date.now() - start,
  };
}

// The staged entry point pins the operator's public key. The private key stays
// with the operator. No route or key in the normal build. No request body,
// arbitrary Redis commands, user answers, URL or price accepted from HTTP.
export function previewHandler(
  publicKey,
  env = process.env,
  request = fetch,
  send = transport,
) {
  return async function POST(req) {
    const deny = () =>
      new Response(null, {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      });
    try {
      const deployment = env.VERCEL_DEPLOYMENT_ID;
      const slot = req.headers.get("x-trial-slot") ?? "";
      const until = Number(req.headers.get("x-trial-until"));
      const now = Date.now();
      if (
        process.env.VERCEL_ENV === "production" ||
        env.VERCEL_ENV !== "preview" ||
        env.VERCEL_TARGET_ENV !== "preview" ||
        env.VERCEL !== "1" ||
        !/^dpl_[\w-]+$/.test(deployment ?? "") ||
        !env.VERCEL_URL?.endsWith(".vercel.app") ||
        new URL(req.url).hostname !== env.VERCEL_URL ||
        req.method !== "POST" ||
        !/^[0-6]:[12]$/.test(slot) ||
        !Number.isSafeInteger(until) ||
        until < now ||
        until > now + 120000 ||
        !env.OPENAI_API_KEY ||
        !env.UPSTASH_REDIS_REST_TOKEN ||
        !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.upstash\.io\/?$/.test(
          env.UPSTASH_REDIS_REST_URL ?? "",
        )
      )
        return deny();
      const [i, m] = slot.split(":").map(Number);
      const report = await runSlot(
        i,
        m,
        {
          authorize: () =>
            verify(
              null,
              Buffer.from([trialKey, deployment, slot, until].join("|")),
              publicKey,
              Buffer.from(
                req.headers.get("x-trial-signature") ?? "",
                "base64url",
              ),
            ),
          claim: async () => {
            const r = await request(env.UPSTASH_REDIS_REST_URL, {
              method: "POST",
              redirect: "error",
              cache: "no-store",
              signal: AbortSignal.timeout(5000),
              headers: {
                Authorization: "Bearer " + env.UPSTASH_REDIS_REST_TOKEN,
                "Content-Type": "application/json",
              },
              body: JSON.stringify([
                "EVAL",
                claimLua,
                1,
                trialKey,
                i,
                m,
                deployment,
              ]),
            });
            if (!r.ok) return 0;
            const data = await r.json();
            return data.error ? 0 : data.result;
          },
          send,
        },
        env.VERCEL_ENV,
      );
      return Response.json(report, {
        headers: { "Cache-Control": "private, no-store" },
      });
    } catch {
      return deny();
    }
  };
}
