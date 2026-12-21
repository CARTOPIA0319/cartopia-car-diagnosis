// Offline preparation only. Never imported by app/. No HTTP endpoint, secrets,
// production data clients or default live transport. Adapters are trusted server
// dependencies, never request parameters. Live approval is deliberately absent.
import { settings, quote } from "../app/api/_lib/diagnosisBudget.js";
import { recommend } from "../app/api/_lib/diagnosisEngine.js";
import { match } from "../app/api/_lib/vehicleMatcher.js";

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
    6,
    "普通車 ミニバン",
    ["スライドドア", "室内が広い"],
    "フィット",
    "乗る人数が変わった",
    "夫婦と幼児2人、祖父母で6人乗車。駐車場が狭く、送迎のためスライドドア必須。",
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
    ["静粛性"],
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
function answers(index) {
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
    requiredSeats === 6
      ? "6人（API指定）"
      : requiredSeats === 2
        ? "1〜2人"
        : "3〜4人";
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
      typeKeys: type ? [type] : [],
      manufacturers: [],
      weightedPreferences: prefs.map((label) => ({ label })),
    },
    otherRequest,
    answerSummary: [
      ["人数", maximumPassengersLabel],
      ["年代", [driver, ...passengerAges].join("、")],
      ["乗り換え", model + "・" + reason],
      ["保有継続", keep ?? "なし"],
      ["回避", avoid.reason ?? "なし"],
      ["希望", [type, ...prefs].filter(Boolean).join("、")],
      ["その他", otherRequest],
    ].map(([label, value]) => ({ label, value })),
  };
}
export const trialKey = "cartopia:preview:luna:824d9ab:v1";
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
if k~='${trialKey}' or redis.call('hget',k,'armed')~='approved' then return 0 end
local i=tonumber(ARGV[1])
local mode=tonumber(ARGV[2])
if not i or i~=math.floor(i) or i<0 or i>=7 or (mode~=1 and mode~=2) then return 0 end
local slot=i..':'..mode
local cost=mode==1 and ${trialPlan().amounts[0]} or ${trialPlan().amounts[1]}
if redis.call('hexists',k,slot)==1 then return 0 end
local function count(field) return tonumber(redis.call('hget',k,field) or '0') end
if count('calls')+mode>21 or count('runs')>=14 or count('spent')+cost>${limits.nanoUSD} then return 0 end
redis.call('hset',k,slot,1,'calls',count('calls')+mode,'runs',count('runs')+1,'spent',count('spent')+cost)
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
    baseline = match(input);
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
