import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cars,
  diagnosisRows,
  match,
  coverage,
  budgetFor,
  isDomesticMaker,
} from "../app/api/_lib/vehicleMatcher.js";
import { POST } from "../app/api/diagnose/route.js";
import {
  settings,
  reserveLua,
  reserve,
  settleLua,
} from "../app/api/_lib/diagnosisBudget.js";
import inv from "../data/inventory.json" with { type: "json" };
import db from "../data/vehicle-specs.json" with { type: "json" };
import { writeFileSync } from "node:fs";
const futureAdvice = {in3:"今の車との役割を見直しましょう。",in5:"荷物の変化も考えましょう。",in10:"乗り降りのしやすさを大切に。"};
const four = {
  requiredSeats: 4,
  desired: {
    typeKeys: ["普通車 セダン"],
    weightedPreferences: [{ label: "4WD" }],
  },
  otherRequest: "220系クラウン",
};
const report = coverage(inv.vehicles);
if (process.argv.includes("--coverage"))
  writeFileSync("coverage.json", JSON.stringify(report, null, 2));
test("snapshot integrity and sources", () => {
  assert.deepEqual(
    report.years.sort(),
    Array.from({ length: 18 }, (_, i) => 2009 + i),
  );
  assert.ok(report.models > 150 && report.groups > 3000);
  for (const [maker, model, code, seats, drive, kei, power, refs] of db.specs) {
    assert.ok(
      maker &&
        model &&
        code &&
        seats > 0 &&
        seats <= 10 &&
        power &&
        refs.length,
    );
    assert.ok(["F", "R", "A"].includes(drive));
    for (const [index] of refs)
      assert.match(db.sources[index].url, /^https:\/\//);
  }
  assert.ok(
    cars.some((c) => c.power === "PHEV") && cars.some((c) => c.power === "EV"),
  );
});
test("minimum capacity and domestic AWD, no invented combinations", () => {
  const selected = match(four).candidates;
  const crown = selected.find((c) => c.model === "クラウン");
  assert.equal(crown.code, "6AA-AZSH21");
  assert.equal(crown.seats, 5);
  for (const name of ["IS"])
    assert.ok(
      selected.some((c) => c.model === name),
      name,
    );
  assert.ok(selected.every((c) => c.drive === "A" && c.seats >= 4));
  assert.ok(selected.every(c => isDomesticMaker(c.maker)));
  const foreign = match({...four, otherRequest:"外車も検討"}).candidates;
  for (const name of ["A4", "3シリーズ", "Cクラス"]) assert.ok(foreign.some(c => c.model === name), name);
  assert.ok(cars.some((c) => c.model === "BRZ"));
  assert.equal(
    match({
      ...four,
      desired: { weightedPreferences: four.desired.weightedPreferences },
    }).candidates.some((c) => c.model === "BRZ"),
    false,
  );
  const mixed = [
    { ...crown, drive: "F", seats: 7 },
    crown,
    { ...crown, drive: null, seats: 8 },
  ];
  const r = match({ ...four, requiredSeats: 7 }, {}, mixed);
  assert.equal(r.candidates.length, 0);
  assert.deepEqual(r.reasons, { "2WD": 1, 定員不足: 1, 根拠不足: 1 });
});
test("family uniqueness, exclusion, unconfirmed door, determinism", () => {
  const input = {
    requiredSeats: 4,
    avoid: { models: ["クラウン"], manufacturers: ["BMW"] },
  };
  const a = match(input).candidates;
  assert.equal(a.length, new Set(a.map((c) => c.maker + c.model)).size);
  assert.ok(
    a.length > 100 &&
      !a.some((c) => c.model.includes("クラウン") || c.maker === "BMW"),
  );
  assert.deepEqual(a, match(input).candidates);
  assert.ok(
    match({ requiredSeats: 4, avoid: { conditions: ["スライドドア"] } })
      .candidates.length > 0,
  );
  assert.ok(
    match({
      requiredSeats: 4,
      avoid: { conditions: ["スライドドア"] },
    }).candidates.every((c) => c.slide === false),
  );
  assert.ok(
    match({
      requiredSeats: 4,
      otherRequest: "スライドドア必須",
    }).candidates.every((c) => c.slide === true),
  );
});
test("no default monthly or daily quota", () => {
  assert.equal(settings({}).month, 0);
  assert.equal(settings({}).userDay, 0);
});
async function simulate(t, mode, scenario = "ok", input = four) {
  const logs = [],
    requests = [],
    settled = [];
  const old = { ...process.env };
  t.after(() => {
    process.env = old;
  });
  process.env = {
    NEXT_PUBLIC_LIFF_ID: "123-sample",
    DIAGNOSIS_MONTH_USD: "2",
    DIAGNOSIS_AI_CALLS: String(mode),
    OPENAI_API_KEY: "mock",
    UPSTASH_REDIS_REST_URL: "https://store.invalid",
    UPSTASH_REDIS_REST_TOKEN: "mock",
  };
  if (["dns", "unlimited", "ambiguous", "noStore"].includes(scenario))
    delete process.env.DIAGNOSIS_MONTH_USD;
  if (scenario === "noStore") delete process.env.UPSTASH_REDIS_REST_URL;
  t.mock.method(console, "info", (_, x) => logs.push(JSON.parse(x)));
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url === "https://api.line.me/oauth2/v2.1/verify")
      return Response.json({
        aud: scenario === "wrong" ? "456" : "123",
        iss: "https://access.line.me",
        exp: 9999999999,
        sub: "U" + "1".repeat(32),
      });
    if (url === "https://store.invalid") {
      if (scenario === "dns" || scenario === "meteredDns")
        throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
      if (scenario === "ambiguous") throw new Error("timeout");
      const cmd = JSON.parse(opts.body);
      if (cmd[1] === reserveLua)
        return Response.json({
          result: ["limit", "busy"].includes(scenario) ? scenario : "ok",
        });
      if (cmd[0] === "GET") return Response.json({ result: "busy" });
      assert.equal(cmd[1], settleLua);
      settled.push(cmd);
      return Response.json({ result: 1 });
    }
    assert.equal(url, "https://api.openai.com/v1/responses");
    const req = JSON.parse(opts.body);
    requests.push(req);
    if (scenario === "timeout") throw new Error("offline");
    const data = JSON.parse(req.input);
    const picks = Array.from({ length: 5 }, (_, id) => ({
      id: scenario === "invalid" ? 999 : id,
      variant: 0,
      decidingFactor: "",
      score: 90 - id,
      reason: "今回の暮らしに合わせた提案" + id + "です。",
    }));
    if (scenario === "crossModel") {
      picks[0].decidingFactor = picks[1].decidingFactor = "同じ条件を満たす構成です。";
      picks[2].decidingFactor = "5ナンバーの個人利用を考えたワゴンです。";
      picks[3].decidingFactor = "希望の車種区分が異なります。";
      picks[4].decidingFactor = "後席を荷室側に寄せてください。";
    }
    if (scenario === "opening") {
      picks[0].decidingFactor = "同じ人数でも運転の場面で選び方が変わります";
      picks[0].reason = "選んだマツダ2より短いです。は便利です。毎日の使い方に合わせます。";
      picks[1].decidingFactor = "99人乗り仕様です。";
    }
    if (scenario === "audit") picks[0].reason = "山田太郎さんの通勤に合います。家族4人で買い物に使えます。";
    const analyzing = scenario === "profile" || scenario === "electric";
    const profile = analyzing
      ? {
          focus: [scenario === "profile" ? "slide" : "electric", "room"],
          family: "小学生の送迎",
          roles: "ノートは通勤用",
          priorities: ["週末の送迎"],
        }
      : { focus: "room", roles: "役割" };
    if (data.options && analyzing) {
      const useSlide = data.profile.focus[0] === "slide";
      const target = data.options.find(([, , , ids]) =>
        useSlide
          ? data.specs[ids[0]][4] === true
          : data.specs[ids[0]][3] === "EV",
      );
      const peer = data.options.find(
        ([, , , ids]) =>
          data.specs[ids[0]][4] === false &&
          data.specs[ids[0]][3] !== "EV" &&
          ids !== target[3],
      );
      const ordered = [
        target,
        peer,
        ...data.options.filter((c) => c !== target && c !== peer),
      ];
      for (const [i, p] of picks.entries()) p.id = ordered[i][0];
      picks[0].reason =
        "週末に子供を送迎したいご家庭には、" +
        (useSlide
          ? "横に引いて開けるドアが役立ちます。"
          : "充電場所の確認をおすすめします。");
      picks[2].reason =
        "ノートとの分担と乗降が不便というお悩みを両立させる案です。";
    }
    if (scenario === "mismatch")
      picks[0].reason = "99人乗り仕様です。まずは実車をご覧ください。";
    if (scenario === "none")
      for (const p of picks) p.reason = "99名乗り仕様です。";
    if (scenario === "snow") picks[0].reason = "雪道でも安心です";
    if (scenario === "uncertain" || scenario === "mixed")
      picks[0].reason =
        "他の候補より室内が広い、または狭いとはこの情報だけでは判断できないため、" +
        (scenario === "mixed" ? "静粛性は最高です。" : "実車で比べてください。");
    if (scenario === "priority") picks[0].reason = "EVを第一候補にしたいご希望に合います。";
    if (scenario === "claim") picks[0].reason = "静粛性は最高です";
    if (scenario === "peerPower") {
      const find = (power) => data.options.find(([, , , ids]) =>
        (data.powerNames ? data.powerNames[data.specs[ids[0]][3]] : data.specs[ids[0]][3]) === power);
      const ev = find("EV"), plug = find("PHEV");
      const ordered = [ev, plug, ...data.options.filter((c) => c !== ev && c !== plug)];
      for (const [i, p] of picks.entries()) p.id = ordered[i][0];
      picks[0].reason = plug[2] + "のPHEVと違って給油はできないため充電場所を決めましょう。この車はPHEVです。";
    }
    if (scenario === "reserve") {
      picks[1].reason = "99人定員です。";
      picks.push({ ...picks[0], id: 5, score: 70, reason: "休日の使い方を優先した案です。" });
    }
    if (scenario === "unaskedFuel")
      picks[0].reason = "駐車枠を考えて選びました。燃費を重視して乗り換える希望に合います。";
    if (scenario === "wrongGeneration")
      picks[0].reason = "確認できる世代は999系です。ほかの条件を優先しました。";
    if (scenario === "capacity")
      picks[0].reason = "99人定員です。ほかの条件を優先しました。";
    if (scenario === "powerMismatch") {
      const car = data.options.find(([, , , ids]) => data.specs[ids[0]][3] === "HV系");
      const j = picks.findIndex((v) => v.id === car[0]);
      if (j > 0) picks[j].id = picks[0].id;
      picks[0].id = car[0];
      picks[0].variant = 0;
      picks[0].reason = "希望に沿うPHEVを軸にできます。給油と充電を使い分けます。";
    }
    if (scenario === "measure")
      picks[0].reason = "全幅9999mmの車です。【未確認】です。実車で比べてください。";
    if (scenario === "wrongSeats") picks[0].reason = "定員は99人です";
    if (scenario === "badVariant") picks[0].variant = 9999;
    if (scenario === "repeat") picks[1].reason = picks[0].reason;
    if (scenario === "sameID") picks[2].id = picks[0].id;
    const value = data.options
      ? { picks, futureAdvice }
      : {
          family: "",
          lifestyle: "",
          replacement: "",
          notes: "",
          priorities: [],
          ...profile,
          focus: [profile.focus].flat(),
        };
    if (scenario === "extra")
      Object.assign(picks[0], {
        model: "偽車種",
        reason: "静粛性は最高",
        seats: 99,
      });
    assert.equal(req.text.format.strict, true);
    assert.equal(req.reasoning.effort, "medium");
    return Response.json({
      status: scenario === "partial" ? "incomplete" : "completed",
      usage: {
        input_tokens: 100,
        output_tokens: 50,
        output_tokens_details: { reasoning_tokens: 20 },
      },
      output: [
        { type: "reasoning" },
        {
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: JSON.stringify(value) }],
        },
      ],
    });
  });
  if (["profile", "electric"].includes(scenario)) {
    const meter = { calls: 0 };
    const { result } = await recommend(
      input,
      match(input),
      { ...settings({}), calls: 2 },
      meter,
    );
    return { result, requests, log: meter };
  }
  const response = await POST({
    json: async () => ({ idToken: "dummy", diagnosisInput: input }),
  });
  return {
    result: (await response.json()).result,
    status: response.status,
    requests,
    logs,
    log: logs[0],
    settled,
  };
}
for (const mode of [1, 2])
  test("route always uses one call with prior setting " + mode, async (t) => {
    const { result, requests, log, settled } = await simulate(t, mode);
    assert.equal(result.mode, "ai");
    assert.equal(requests.length, 1);
    assert.ok(requests.every((r) => !r.tools));
    assert.equal(
      JSON.parse(requests.at(-1).input).options.length,
      match(four).candidates.length,
    );
    assert.equal(log.nanoUSD, 35000);
    assert.equal(settled.length, 1);
    assert.doesNotMatch(JSON.stringify(result), /偽車種|静粛性は最高/);
    assert.ok(
      result.recommendations.every(
        (c) => c.maxSeats !== 99 && c.model.includes("4WD"),
      ),
    );
  });
for (const [scenario, status, calls] of [
  ["invalid", 200, 1],
  ["timeout", 200, 1],
  ["busy", 409, 0],
  ["limit", 200, 0],
  ["wrong", 401, 0],
])
  test(scenario, async (t) => {
    const r = await simulate(t, 1, scenario);
    assert.equal(r.status, status);
    assert.equal(r.requests.length, calls);
    if (status === 200) assert.equal(r.result.mode, "basic");
    if (scenario === "timeout") assert.equal(r.settled[0].at(-2), 0);
  });
test("active coverage excludes cross-brand data and supports overlapping variants", () => {
  assert.ok(
    !db.specs.some(
      ([m, n]) => /^Mini\b/i.test(n) && !["BMW", "MINI"].includes(m),
    ),
  );
  assert.ok(!cars.some((c) => c.tags.includes("普通車 undefined")));
  const broad = match({ requiredSeats: 2, otherRequest:"外車も検討" }).candidates;
  assert.equal(
    match({ requiredSeats: 2, otherRequest:"外車も検討" }, {}, cars).candidates.length,
    report.models,
  );
  assert.equal(broad.length, 441);
  assert.ok(
    broad
      .find((x) => x.model === "クラウン")
      .options.some((c) => c.drive === "A"),
  );
  assert.ok(
    match({
      requiredSeats: 4,
      avoid: { conditions: ["輸入車"] },
    }).candidates.every((c) => c.imported === false),
  );
  assert.ok(
    match({
      requiredSeats: 4,
      desired: { typeKeys: ["普通車 EV・HV"] },
    }).candidates.every((c) => ["EV", "PHEV", "HV系"].includes(c.power)),
  );
});
test("missing API key cannot call the advisor", async (t) => {
  const env = process.env;
  process.env = { NEXT_PUBLIC_LIFF_ID: "123-unit" };
  t.after(() => {
    process.env = env;
  });
  const calls = [];
  t.mock.method(console, "info", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return Response.json({
      aud: "123",
      iss: "https://access.line.me",
      exp: 9999999999,
      sub: "U" + "1".repeat(32),
    });
  });
  const response = await POST({
    json: async () => ({ diagnosisInput: four, idToken: "test" }),
  });
  assert.equal((await response.json()).result.mode, "basic");
  assert.deepEqual(calls, ["https://api.line.me/oauth2/v2.1/verify"]);
});

test("series join retains every original drivetrain and occupancy tuple", () => {
  const raw = new Set(
    db.specs.map(([maker, , code, seats, drive, , power]) =>
      [maker, code, seats, drive, power].join("|"),
    ),
  );
  for (const c of cars)
    assert.ok(raw.has([c.maker, c.code, c.seats, c.drive, c.power].join("|")));
  const options = match({ requiredSeats: 1, otherRequest:"外車も検討" }, {}, cars).candidates.flatMap(
    (c) => c.options,
  );
  assert.ok(options.length < cars.length);
  const series = new Set(
    options.map((c) =>
      [
        c.maker,
        c.model,
        c.generation ?? c.code,
        c.seats,
        c.drive,
        c.power,
        c.slide,
      ].join("|"),
    ),
  );
  for (const c of cars)
    assert.ok(
      series.has(
        [
          c.maker,
          c.model,
          c.generation ?? c.code,
          c.seats,
          c.drive,
          c.power,
          c.slide,
        ].join("|"),
      ),
    );
  assert.ok(
    !cars.some((c) => c.model === "ヴェルファイア" && /-AGH4/.test(c.code)),
  );
});
test("generation and door evidence never propagate to an unrelated generation", () => {
  const find = (model, code) =>
    cars.find((c) => c.model === model && c.code.endsWith("-" + code));
  assert.equal(find("オデッセイ", "RC1").slide, true);
  assert.equal(find("オデッセイ", "RB3").slide, false);
  assert.equal(find("クラウン", "AZSH21").slide, false);
  assert.equal(find("クラウン", "AZSH21").salesPeriod, undefined);
  assert.ok(find("N-BOX", "JF3").salesPeriod);
  assert.equal(find("N-BOXスラッシュ", "JF1").slide, false);
  assert.ok(report.unavailable.slideUnknown / report.eligibleRows < 0.85);
});
test("coverage distinguishes inventory aliases and missing powertrains", () => {
  const fixture = coverage([
    { makerName: "ホンダ", carName: "Ｎ－ＢＯＸジョイ" },
    { makerName: "ホンダ", carName: "Ｎ－ＶＡＮ＋スタイル" },
    { makerName: "トヨタ", carName: "未確認テスト車ＰＨＥＶ" },
  ]);
  assert.deepEqual(fixture.missingInventory, ["トヨタ 未確認テスト車ＰＨＥＶ"]);
  assert.equal(fixture.inventoryMatched, 2);
  assert.ok(report.generations >= 70);
  assert.ok(report.byPower.EV >= 12 && report.byPower.PHEV >= 4);
  const trucks = match({
    requiredSeats: 2,
    desired: { typeKeys: ["軽自動車 トラック"] },
    otherRequest: "4WD必須",
  }).candidates;
  assert.ok(
    trucks.length >= 6 &&
      trucks.every((c) =>
        c.options.every((v) => v.drive === "A" && v.seats === 2),
      ),
  );
  assert.equal(match({ requiredSeats: 3 }, {}, trucks).candidates.length, 0);
});
for (const mode of [1, 2])
  test("all families and personal context reach ranking " + mode, async (t) => {
    const input = {
      requiredSeats: 1,
      passengerAges: ["小学生"],
      household: {
        replacementTarget: { model: "フィット" },
        retainedCars: [{ model: "ノート" }],
        replacementReasons: ["家族が増える"],
      },
      otherRequest: "週末はキャンプに行く。外車も検討",
    };
    const { result, requests, log } = await simulate(t, mode, "ok", input);
    assert.equal(result.mode, "ai");
    const {
      options,
      specs, makerNames,
      answers: sentAnswers,
    } = JSON.parse(requests.at(-1).input);
    assert.deepEqual(
      new Set(options.map(([, maker, model]) => (makerNames?.[maker] ?? maker) + "|" + model)),
      new Set(diagnosisRows.map((c) => c.maker + "|" + c.model)),
    );
    assert.ok(
      options.every(
        ([, , , ids]) =>
          ids.length &&
          ids.every((id) => specs[id]) &&
          new Set(ids).size === ids.length,
      ),
    );
    assert.deepEqual(sentAnswers.household, input.household);
    assert.equal(sentAnswers.otherRequest, input.otherRequest);
    for (const [i, rec] of result.recommendations.entries())
      assert.equal(rec.reason, "今回の暮らしに合わせた提案" + i + "です。");
    assert.doesNotMatch(JSON.stringify(log), /キャンプ|フィット|ノート/);
  });

test("mixed door options, generation changes and model evidence", () => {
  const find = (n, ch) =>
    cars.find((c) => c.model === n && c.code.endsWith("-" + ch));
  assert.equal(find("ソリオ", "MA34S").slide, false);
  assert.equal(find("ソリオ", "MA15S").slide, true);
  assert.equal(find("ムーヴ", "LA850S").slide, true);
  assert.equal(find("ムーヴ", "LA150S").slide, false);
  assert.equal(find("eKワゴン", "H82W").slide, null);
  assert.ok(
    cars
      .filter((c) => c.model === "IS")
      .every((c) => c.slide === false && c.doorSource),
  );
  assert.ok(report.unknownDoors.length / report.models < 0.05);
  assert.ok(report.unavailable.slideUnknown / report.eligibleRows < 0.05);
  assert.equal(
    Object.values(report.reviewCounts).reduce((a, b) => a + b, 0),
    report.unresolved.length,
  );
});
test("verified examples and power-specific stock aliases", () => {
  for (const [model, code, seats] of [
    ["ハリアー", "6LA-AXUP85", 5],
    ["ミニキャブトラック", "3BD-DS16T", 2],
    ["レジアスエース", "QDF-GDH206V", 5],
  ])
    assert.ok(
      cars.some(
        (c) =>
          c.model === model &&
          c.code === code &&
          c.drive === "A" &&
          c.seats === seats,
      ),
    );
  assert.ok(
    cars
      .filter((c) => c.other.includes("ハリアーPHEV"))
      .every((c) => c.power === "PHEV"),
  );
});
test("purchase ceiling is soft, year boundaries and ambiguous amounts are not prices", () => {
  for (const otherRequest of [
    "月々3万円以内",
    "頭金30万円、予算150万円",
    "年収500万円",
    "予算200万円以上",
    "予算100〜150万円",
    "予算150万円程度",
  ])
    assert.equal(budgetFor({ otherRequest }), null);
  const input = { requiredSeats: 4, otherRequest: "予算は１５０万円以内" };
  assert.equal(budgetFor(input).ceiling, 150);
  const r = match(input);
  assert.deepEqual(
    new Set(r.candidates.map((c) => c.maker + c.model)),
    new Set(
      match({ requiredSeats: 4 }).candidates.map((c) => c.maker + c.model),
    ),
  );
  assert.ok(r.candidates.some((c) => !c.generation));
});
for (const scenario of ["profile", "electric"])
  test(
    "profile drives ordering and grounded comparisons " + scenario,
    async (t) => {
      const input = {
        requiredSeats: 4,
        passengerAges: ["小学生"],
        household: {
          replacementReasons: ["乗降が不便"],
          retainedCars: [{ model: "ノート" }],
        },
        otherRequest: "週末に子供を送迎したい。電気自動車も検討",
      };
      const { result, requests } = await simulate(t, 2, scenario, input);
      assert.equal(result.mode, "ai");
      assert.equal(requests.length, 2);
      const [analysis, ranking] = requests.map((r) => JSON.parse(r.input));
      assert.deepEqual(analysis, ranking.answers);
      assert.equal(ranking.profile.roles, "ノートは通勤用");
      const baseline = match(input),
        ranked = match(input, ranking.profile);
      assert.equal(ranking.options.length, baseline.candidates.length);
      assert.deepEqual(
        ranking.options.map((c) => c[2]),
        ranked.candidates.map((c) => c.model),
      );
      assert.notDeepEqual(
        ranking.options.map((c) => c[2]),
        baseline.candidates.map((c) => c.model),
      );
      const first = result.recommendations[0];
      assert.match(first.reason, /週末に子供を送迎したい/);
      if (scenario === "profile") assert.match(first.reason, /横に引いて/);
      else assert.match(first.model, /EV/);
      assert.match(
        result.recommendations[2].reason,
        /ノート.*乗降が不便.*両立/,
      );
      assert.doesNotMatch(JSON.stringify(result), /架空の装備|静粛性/);
    },
  );

test("budget affects only ordering and sends no raw inventory", async (t) => {
  const input = {
    requiredSeats: 4,
    otherRequest: "予算は150万円以内で週末の買い物",
  };
  const { result, requests } = await simulate(t, 2, "ok", input);
  const sent = JSON.parse(requests.at(-1).input);
  assert.equal(sent.budget, 150);
  assert.equal(
    sent.options.length,
    match({ requiredSeats: 4 }).candidates.length,
  );
  assert.doesNotMatch(
    JSON.stringify(sent),
    /stockId|editUrl|bodyPrice|sourcePageUrl/,
  );
  assert.match(result.overview, /実際の価格は年式・グレード/);
});

import { runSlot, trialPlan } from "./previewTrial.mjs";
import { comparison, recommend } from "../app/api/_lib/diagnosisEngine.js";
for (const scenario of ["extra", "partial"])
  test("strict output fallback: " + scenario, async (t) => {
    const r = await simulate(t, 1, scenario);
    assert.equal(r.result.mode, "basic");
    assert.equal(r.requests.length, 1);
    assert.equal(r.log.reasoning, 20);
    assert.equal(r.log.nanoUSD, 35000);
  });
test("Responses caps, refusal and unknown usage fail closed", async () => {
  const baseline = match(four),
    cfg = settings({});
  for (const [input, output] of [
    [60001, 1],
    [10, cfg.rankingCap + 1],
    [1, 2],
    [10, 1],
  ]) {
    const meter = { calls: 0 };
    await assert.rejects(
      recommend(four, baseline, cfg, meter, async () => ({
        status: "completed",
        usage: {
          input_tokens: input,
          output_tokens: output,
          output_tokens_details: { reasoning_tokens: input === 1 ? 3 : 0 },
        },
        output: [
          {
            type: "message",
            role: "assistant",
            content: [{ type: "refusal" }],
          },
        ],
      })),
      input === 10 && output === 1 ? /REFUSAL/ : /USAGE/,
    );
    assert.equal(meter.calls, 1);
  }
  const m = { calls: 0 };
  await assert.rejects(
    recommend(
      { ...four, otherRequest: "長".repeat(22000) },
      baseline,
      cfg,
      m,
      () => assert.fail(),
    ),
    /CAP/,
  );
  assert.equal(m.calls, 0);
});
test("preview requires trusted authorization, ledger and a fixed slot", async () => {
  const deps = {
    authorize: async () => true,
    claim: async () => 0,
    send: () => assert.fail(),
  };
  for (const env of ["production", "development", "local"])
    await assert.rejects(runSlot(0, 1, deps, env), /LOCKED/);
  await assert.rejects(runSlot(0, 1, {}, "preview"), /LOCKED/);
  await assert.rejects(
    runSlot(0, 1, { ...deps, authorize: async () => false }, "preview"),
    /LOCKED/,
  );
  for (const [i, m] of [
    [-1, 1],
    [7, 1],
    [0, 3],
    [0.1, 2],
  ])
    await assert.rejects(runSlot(i, m, deps, "preview"), /SLOT/);
  await assert.rejects(runSlot(0, 1, deps, "preview"), /BLOCKED/);
});
test("14 isolated fixtures keep all families; no tools, no retries, token costs include reasoning once", async () => {
  const plan = trialPlan(),
    claimed = new Set();
  let spent = 0,
    calls = 0;
  const deps = {
    authorize: async () => true,
    claim: async (_, key, i, m) => {
      const id = key + i + m;
      if (claimed.has(id)) return 0;
      claimed.add(id);
      return 1;
    },
    send: async (c, b) => {
      calls++;
      assert.equal(b.model, c.model);
      assert.equal(b.tools, undefined);
      assert.equal(b.store, false);
      assert.equal(b.text.format.strict, true);
      assert.equal(b.prompt_cache_options.mode, "explicit");
      const analysis = b.text.format.name === "analysis";
      assert.equal(b.max_output_tokens, analysis ? 2048 : 16384);
      const value = analysis
        ? {
            priorities: ["送迎"],
            family: "家族",
            lifestyle: "生活",
            replacement: "買替",
            roles: "役割",
            notes: "要望",
            focus: ["room"],
          }
        : {
            futureAdvice,
            picks: Array.from({ length: 5 }, (_, id) => ({
              id,
              variant: 0,
              decidingFactor: "",
              reason: "提案" + id,
              score: 90 - id,
            })),
          };
      return {
        status: "completed",
        usage: {
          input_tokens: 100,
          input_tokens_details: { cached_tokens: 10, cache_write_tokens: 10 },
          output_tokens: 50,
          output_tokens_details: { reasoning_tokens: 20 },
        },
        output: [
          {
            type: "message",
            role: "assistant",
            content: [{ type: "output_text", text: JSON.stringify(value) }],
          },
        ],
      };
    },
  };
  for (let i = 0; i < 7; i++) {
    const [a, b] = await Promise.all(
      [1, 2].map((m) => runSlot(i, m, deps, "preview")),
    );
    assert.deepEqual(a.input, b.input);
    assert.equal(a.eligible, b.eligible);
    for (const x of [a, b]) {
      assert.equal(x.trace.at(-1).options.length, x.eligible);
      assert.equal(x.meter.calls, x.mode);
      assert.equal(x.meter.nanoUSD, 34350 * x.mode);
      assert.equal(x.response.result.recommendations.length, 5);
      spent += x.reserved;
      for (const t of x.trace)
        assert.ok(t.bound <= (t.name === "analysis" ? 8000 : 60000));
    }
  }
  assert.equal(spent, plan.total);
  assert.equal(calls, 21);
  assert.ok(Number.isFinite(plan.yen) && plan.yen > 0);
  await assert.rejects(runSlot(0, 1, deps, "preview"), /BLOCKED/);
});
test("lost response consumes slot without retry", async () => {
  let n = 0;
  const r = await runSlot(
    0,
    2,
    {
      authorize: async () => true,
      claim: async () => 1,
      send: async () => {
        n++;
        throw Error("timeout");
      },
    },
    "preview",
  );
  assert.equal(n, 1);
  assert.equal(r.reserved, trialPlan().amounts[1]);
  assert.equal(r.meter.uncertain, true);
});

import {
  answers,
  trialRows,
  previewHandler,
  trialKey,
  claimLua,
} from "./previewTrial.mjs";
import { generateKeyPairSync, sign } from "node:crypto";
test("UI passenger ranges and separate 6-seat lower bound", () => {
  const family = answers(1);
  assert.equal(family.maximumPassengersLabel, "6〜7人");
  assert.equal(family.requiredSeats, 7);
  const options = (n) =>
    match({ ...family, requiredSeats: n }, {}, trialRows).candidates.flatMap(
      (c) => c.options,
    );
  assert.ok(options(6).some((c) => c.seats === 6));
  assert.ok(
    options(7).length &&
      options(7).every((c) => c.seats >= 7 && c.slide === true),
  );
  for (let i = 0; i < 7; i++) {
    const a = answers(i);
    assert.ok(
      a.desired.typeKeys.length &&
        a.desired.weightedPreferences.every((p) => p.weight > 0),
    );
  }
});
test("explicit power restrictions and soft low-emission group", () => {
  const powers = (otherRequest) =>
    new Set(
      match({ ...answers(4), otherRequest }, {}, trialRows).candidates.flatMap(
        (c) => c.options.map((v) => v.power),
      ),
    );
  assert.ok(powers(answers(4).otherRequest).has("HV系"));
  assert.ok(powers("EV必須ではない").has("HV系"));
  assert.deepEqual(powers("EVまたはPHEV限定"), new Set(["EV", "PHEV"]));
  assert.deepEqual(powers("ＰＨＥＶのみ"), new Set(["PHEV"]));
  assert.deepEqual(powers("EVが必須"), new Set(["EV"]));
});
test("trial evidence and model exceptions stay isolated", () => {
  assert.ok(
    trialRows.every(
      (c) =>
        !c.source.url.includes("carsensor") &&
        !c.doorSource?.url.includes("carsensor"),
    ),
  );
  assert.ok(
    trialRows.some(
      (c) =>
        c.code === "6AA-AZSH21" &&
        c.drive === "A" &&
        c.seats === 5 &&
        c.generation === "220系",
    ),
  );
  for (const c of trialRows) {
    if (c.doorSource)
      assert.ok(
        c.generation ||
          (c.doorScope === "chassis" && c.code && c.slide === true),
      );
    if (c.model === "オデッセイ" && c.generation)
      assert.equal(c.slide, c.generation === "RC系");
    if (["ムーヴ", "ソリオ", "ステラ", "オッティ"].includes(c.model))
      assert.equal(c.slide, null);
  }
  assert.ok(!trialKey.startsWith("diagnosis:"));
});
test("Preview signature, deployment, expiry and scoped REST command fail closed", async () => {
  const operator = generateKeyPairSync("ed25519"),
    outsider = generateKeyPairSync("ed25519");
  const env = {
    VERCEL: "1",
    VERCEL_ENV: "preview",
    VERCEL_TARGET_ENV: "preview",
    VERCEL_URL: "test.vercel.app",
    VERCEL_DEPLOYMENT_ID: "dpl_local",
    UPSTASH_REDIS_REST_URL: "https://mock.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "fake",
    OPENAI_API_KEY: "mock",
  };
  let claims = 0,
    sends = 0,
    allowed = 0;
  const call = (
    key = operator,
    delta = {},
    slot = "0:1",
    until = Date.now() + 30000,
  ) => {
    const sig = sign(
      null,
      Buffer.from([trialKey, env.VERCEL_DEPLOYMENT_ID, "0:1", until].join("|")),
      key.privateKey,
    );
    const req = new Request("https://test.vercel.app/api/trial", {
      method: "POST",
      headers: {
        "x-trial-slot": slot,
        "x-trial-until": String(until),
        "x-trial-signature": sig.toString("base64url"),
      },
    });
    return previewHandler(
      operator.publicKey,
      { ...env, ...delta },
      async (url, opt) => {
        claims++;
        assert.deepEqual(JSON.parse(opt.body), [
          "EVAL",
          claimLua,
          1,
          trialKey,
          0,
          1,
          "dpl_local",
        ]);
        assert.equal(opt.redirect, "error");
        return Response.json({ result: allowed });
      },
      async () => {
        sends++;
        throw Error("timeout");
      },
    )(req);
  };
  for (const req of [
    call(outsider),
    call(operator, { VERCEL_ENV: "production" }),
    call(operator, { VERCEL_TARGET_ENV: "production" }),
    call(operator, { VERCEL_DEPLOYMENT_ID: "dpl_other" }),
    call(operator, {}, "1:2"),
    call(operator, {}, "0:1", Date.now() - 1),
  ])
    assert.equal((await req).status, 403);
  assert.equal(claims, 0);
  assert.equal((await call()).status, 403);
  assert.equal(sends, 0);
  allowed = 1;
  const result = await (await call()).json();
  assert.equal(result.reserved, trialPlan().amounts[0]);
  assert.equal(sends, 1);
  assert.equal(claims, 2);
});
test("approved manufacturer facts are shared, snapshot stays intact", () => {
  assert.strictEqual(trialRows, diagnosisRows);
  assert.equal(report.models, 444);
  assert.equal(new Set(diagnosisRows.map((c) => c.maker + c.model)).size, 441);
  const snapshot = new Set(
    cars.map((c) =>
      [c.maker, c.model, c.code, c.seats, c.drive, c.power].join("|"),
    ),
  );
  for (const c of diagnosisRows)
    assert.ok(
      snapshot.has(
        [c.maker, c.model, c.code, c.seats, c.drive, c.power].join("|"),
      ),
    );
  const all = JSON.stringify(match({ requiredSeats: 1 }).candidates);
  assert.doesNotMatch(all, /carsensor\.net/);
  for (const m of ["レジアスエース", "Honda e", "ゼスト"])
    assert.ok(!diagnosisRows.some((c) => c.model === m));
  for (const m of [
    "ソルテラ",
    "サクシード",
    "タウンエース",
    "ハイラックス",
    "スクラムワゴン",
    "eKクロスEV",
    "ミニキャブトラック",
    "ミニキャブバン",
    "キックス",
  ])
    assert.ok(diagnosisRows.some((c) => c.model === m));
});
test("school run restores passenger models, never infers doors for another chassis", () => {
  const result = match(answers(3)).candidates;
  for (const name of [
    "タント",
    "スペーシア",
    "ルークス",
    "デリカミニ",
    "ムーヴキャンバス",
    "ワゴンRスマイル",
    "ウェイク",
    "N-BOX",
  ])
    assert.ok(
      result
        .find((c) => c.model === name)
        ?.options.every(
          (x) => x.slide === true && x.seats >= 4 && x.doorSource,
        ),
    );
  assert.ok(result.every((c) => c.options.every((v) => v.slide === true)));
  assert.equal(
    diagnosisRows.find((c) => c.model === "タント" && c.code.endsWith("L375S"))
      .slide,
    null,
  );
  assert.ok(
    match(answers(5)).candidates.every((c) =>
      c.options.every((x) => x.seats >= 2 && x.drive === "A"),
    ),
  );
});

for (const [scenario, code] of Object.entries({
  badVariant: "VARIANT",
  repeat: "DUPLICATE_REASON",
  sameID: "DUPLICATE_ID",
  invalid: "UNKNOWN_ID",
  extra: "SCHEMA",
  timeout: "TRANSPORT",
})) {
  test("safe failure diagnostics " + scenario, async (t) => {
    const { log, result, requests } = await simulate(t, 1, scenario);
    assert.equal(result.mode, "basic");
    assert.equal(requests.length, 1);
    assert.equal(log.failure, code);
    assert.ok(log.stage);
    assert.doesNotMatch(JSON.stringify(log), /雪道|静粛性|dummy|offline/);
  });
}

for (const [scenario, code] of Object.entries({
  snow: "UNSUPPORTED_CONTEXT_snow",
  claim: "UNVERIFIED_CLAIM",
  mixed: "UNVERIFIED_CLAIM",
  priority: "UNSUPPORTED_CONTEXT_priority",
  wrongSeats: "SEATS",
  mismatch: "SEATS",
  none: "SEATS",
})) {
  test("omit ungrounded text without retry: " + scenario, async (t) => {
    const { result, log, requests } = await simulate(t, 1, scenario);
    assert.equal(requests.length, 1);
    assert.equal(log.omissions[0].code, code);
    assert.doesNotMatch(JSON.stringify(result), /99[人名]|雪道|静粛性は最高/);
    assert.equal(result.mode, scenario === "none" ? "basic" : "ai");
    assert.equal(
      result.recommendations.length,
      ["none", "mismatch"].includes(scenario) ? 5 : 4,
    );
    if (scenario === "mismatch")
      assert.equal(
        result.recommendations[0].reason,
        "まずは実車をご覧ください。",
      );
    if (scenario === "none") assert.equal(log.failure, "EMPTY_REASON");
  });
}

test("retain explicit uncertainty about cabin dimensions", async (t) => {
  const { result } = await simulate(t, 1, "uncertain");
  assert.match(result.recommendations[0].reason, /判断できない/);
});

test("dimensions stay with the published model and code", () => {
  const find = (code) => diagnosisRows.find((v) => v.code === code);
  const example = find("5BA-MXPC10G");
  assert.equal(comparison(example).values.全幅, 1695);
  assert.equal(comparison(find("3BA-NCP175G")).values.全幅, undefined);
  assert.equal(comparison({ ...example, model: "他車" }).url, undefined);
});

test("WLTC follows the cited row, seats and drive", () => {
  const car = diagnosisRows.find((c) => c.code === "6AA-AZSH21");
  assert.equal(comparison(car).values.WLTC, 18.2);
  for (const change of [{ seats: 3 }, { drive: "F" }, { code: "other" }])
    assert.equal(comparison({ ...car, ...change }).values.WLTC, undefined);
});

test("ignore unsupported measurements and preserve independent sentences", async (t) => {
  const { result, log } = await simulate(t, 1, "measure");
  assert.equal(log.omissions.length, 2);
  assert.equal(result.recommendations[0].reason, "実車で比べてください。");
});

test("Sienta step and cargo measurements respect seats, generation and drive", () => {
  const get = (code, seats) => comparison(diagnosisRows.find(
    (v) => v.code === code && v.seats === seats,
  )).values;
  const five = get("5BA-MXPC10G", 5);
  const seven = get("6AA-MXPL10G", 7);
  assert.equal(five.乗り込み口地上高, 330);
  assert.equal(seven.乗り込み口地上高, 330);
  assert.equal(five.後席使用時の荷室長, 840);
  assert.equal(seven.後席使用時の荷室長, undefined);
  assert.equal(five["3列目格納時の荷室幅"], undefined);
  assert.equal(seven["3列目格納時の荷室幅"], 1265);
  assert.equal(get("3BA-NCP175G", 6).乗り込み口地上高, undefined);
});

test("do not claim PHEV or charging for HV in a mixed family", async (t) => {
  const { result, log } = await simulate(t, 1, "powerMismatch");
  assert.equal(log.omissions[0].code, "POWER");
  assert.equal(result.recommendations.length, 4);
  assert.doesNotMatch(result.recommendations.map((x) => x.reason).join(""), /給油|充電|PHEV/);
});

test("explicit power filters respect the requested propulsion", () => {
  for (const [query, power] of [["EV","EV"],["PHEV","PHEV"],["HV","HV系"]]) {
    const rows = match({ requiredSeats: 4, otherRequest: query + "限定" }).candidates;
    assert.ok(rows.length);
    assert.ok(rows.every((c) => c.options.every((v) => v.power === power)));
  }
  assert.ok(match({requiredSeats:4,otherRequest:"HV限定ではない"}).candidates
    .some((c) => c.options.some((v) => v.power === "EV")));
});

for (const scenario of ["wrongGeneration", "capacity"])
  test("retain independent sentences after " + scenario, async (t) => {
    const { result } = await simulate(t, 1, scenario);
    assert.equal(result.recommendations[0].reason, "ほかの条件を優先しました。");
    assert.equal(result.recommendations.length, 5);
  });

test("official fuel figures retain their cycles and model boundaries", () => {
  for (const [code, cycle] of [["6BA-JF5","JC08"],["5BA-LA650S","JC08"],
    ["4BA-BB2A","JC08"],["5BA-GT1","WLTC"]]) {
    const c = diagnosisRows.find(v => v.code === code);
    const v = comparison(c).values;
    assert.ok(v[cycle] > 0);
    assert.equal(v[cycle === "WLTC" ? "JC08" : "WLTC"], undefined);
    assert.equal(comparison({...c,code:"invalid"}).values[cycle], undefined);
  }
});

test("one AI call can supply a verified replacement for a rejected reason", async (t) => {
  const { result, requests } = await simulate(t, 1, "reserve");
  assert.equal(requests.length, 1);
  assert.equal(result.recommendations.length, 5);
  assert.equal(result.recommendations[4].reason, "休日の使い方を優先した案です。");
  assert.deepEqual(result.recommendations.map((v) => v.rank), [1,2,3,4,5]);
});

test("a verified peer comparison cannot authorize an unsupported power claim", async (t) => {
  const { result, log } = await simulate(t, 1, "peerPower", { requiredSeats: 4 });
  assert.match(result.recommendations[0].reason, /PHEVと違って/);
  assert.doesNotMatch(result.recommendations[0].reason, /この車はPHEV/);
  assert.equal(log.omissions[0].code, "POWER");
});

test("new comparison facts apply only to verified codes", () => {
  const metrics = code => comparison(diagnosisRows.find(v => v.code === code)).values;
  for (const code of ["5BA-BB1A", "5BA-BB5A"]) {
    assert.equal(metrics(code).室内高, 1400);
    assert.equal(metrics(code).最小回転半径, undefined);
  }
  assert.equal(metrics("4BA-BB2A").室内高, undefined);
  for (const code of ["3BD-S510J","3BD-S510U","3BD-DR16T"])
    assert.equal(metrics(code).最大積載量, 350);
});

test("a requested generation in a contrast cannot license a false generation", async () => {
  const input = {requiredSeats:4, otherRequest:"220系クラウン希望、4WD必須"};
  const meter = {calls:0};
  const {result} = await recommend(input, match(input), settings(1), meter, async (_, body) => {
    const {options, specs, eras} = JSON.parse(body.input);
    const crown = options.find(o => o[2] === "クラウン");
    const variant = crown[3].findIndex(id => eras[specs[id][5]]?.[0] === "220系");
    const picks = [crown,...options.filter(o => o!==crown).slice(0,4)].map(([id],i) => ({
      id, variant:i ? 0 : variant, score:95-i,
      decidingFactor: "",
      reason:i===1 ? "220系以外も候補にできます。この車は220系です。" : "選ぶ理由"+i+"です。購入総額は別途確認しましょう。",
    }));
    return {status:"completed",usage:{input_tokens:100,output_tokens:300},
      output:[{type:"message",role:"assistant",content:[{type:"output_text",text:JSON.stringify({picks,futureAdvice})}]}]};
  });
  assert.equal(result.recommendations[1].reason,"220系以外も候補にできます。");
  assert.equal(result.recommendations.filter(v=>v.reason.includes("購入総額")).length,1);
  assert.equal(meter.calls,1);
});

test("do not turn fuel information into a customer request", async t => {
  const {result} = await simulate(t, 1, "unaskedFuel", {requiredSeats:4, otherRequest:"駐車枠が狭い"});
  assert.equal(result.recommendations[0].reason,"駐車枠を考えて選びました。");
});

for (const scenario of ["unlimited", "dns", "noStore", "meteredDns", "ambiguous"]) {
  test("existing authentication and optional limits: " + scenario, async t => {
    const r = await simulate(t, 1, scenario, { ...four, marker: scenario });
    const paid = !["meteredDns", "ambiguous"].includes(scenario);
    assert.equal(r.result.mode, paid ? "ai" : "basic");
    assert.equal(r.requests.length, Number(paid));
    if (scenario === "unlimited") assert.equal(r.settled[0][2], 2);
    if (["dns", "noStore"].includes(scenario)) assert.equal(r.log.deduplication, "instance");
  });
}

test("local fallback serializes one user and reuses only identical answers", async t => {
  const env = process.env;
  process.env = { OPENAI_API_KEY: "mock" };
  t.after(() => { process.env = env; });
  const claim = (user, input) => reserve(user, input, "v", settings());
  const tickets = await Promise.all([claim("a", four), claim("a", four)]);
  assert.deepEqual(tickets.map(t => t.status).sort(), ["busy", "ok"]);
  assert.equal((await claim("a", {})).status, "busy");
  const other = await claim("b", four);
  assert.equal(other.status, "ok");
  await other.finish(null);
  assert.equal((await claim("b", four)).status, "busy");
  const value = { result: { mode: "ai" } };
  await tickets.find(t => t.status === "ok").finish(1, value);
  assert.deepEqual(await claim("a", four), { status: "cached", response: value });
  const next = await claim("a", {});
  assert.equal(next.status, "ok");
  await next.finish(null);
});

import { logDiagnosis, redact } from "../app/api/_lib/diagnosisLog.js";

function readSection(logs, name) {
  const chunks = logs.filter(x => x.section === name);
  if (chunks.length === 1) return chunks[0].data;
  assert.ok(chunks.length && chunks.length === chunks[0].parts);
  return JSON.parse(chunks.sort((a,b) => a.part-b.part).map(c => c.fragment).join(""));
}
test("correlate safe answers and AI output without altering the API", async t => {
  const privateText = "山田太郎 東京都港区芝1丁目2番3号 ０９０－１２３４－５６７８ 太郎@example.com U" + "a".repeat(32);
  const input = {
    ...four, maximumPassengersLabel:"3〜4人", driverAges:["30〜39歳"], passengerAges:["5歳"],
    household:{ ownedCars:[{mainDriver:"山田太郎",model:"フィット",bodyType:"普通車 コンパクトカー"}],
      replacementReasonMemo:privateText, retainedCars:[], replacementReasons:["大きすぎる"] },
    avoid:{ models:["BRZ"], manufacturerReason:privateText, modelReason:"故障" },
    otherRequest:"夫婦で通勤。予算150万円。"+privateText,
    answerSummary:[{label:"raw",value:"sk-SecretValue"}], arbitrary:"raw-secret",
  };
  const {logs, requests, result} = await simulate(t,1,"audit",input);
  assert.equal(result.mode,"ai");
  assert.match(result.recommendations[0].reason,/山田太郎/);
  assert.equal(JSON.parse(requests[0].input).answers.otherRequest,input.otherRequest);
  assert.doesNotMatch(JSON.stringify(logs),/山田|太郎|東京都|港区|芝1|090|０９０|1234|example|aaaaaaa|dummy|SecretValue|raw-secret|idToken|accessToken/);
  assert.ok(logs.every(l => l.id === logs[0].id && l.at === logs[0].at));
  const q=readSection(logs,"questions");
  assert.equal(q.Q1.maximumPassengersLabel,"3〜4人");
  assert.equal(q.Q2.ownedCars[0].model,"フィット");
  assert.deepEqual(q.Q3.weightedPreferences,["4WD"]);
  assert.deepEqual(q.Q4.models,["BRZ"]);
  assert.match(q.Q5.otherRequest,/夫婦で通勤。予算150万円/);
  const conditions=readSection(logs,"conditions");
  assert.equal(conditions.must4,true);
  assert.equal(conditions.budgetManYen,150);
  assert.equal(conditions.aiCalled,true);
  const recs=readSection(logs,"recommendations");
  assert.deepEqual(recs.map(x=>x.model), result.recommendations.map(x=>x.model));
  assert.match(recs[0].reason,/家族4人で買い物/);
  assert.deepEqual(readSection(logs,"eligible"),JSON.parse(requests[0].input).options.map(c=>c[1]+" "+c[2]));
  for (const [reason,group] of Object.entries(readSection(logs,"excludedVariants")))
    assert.equal(Object.values(group).reduce((a,b)=>a+b,0),logs[0].exclusions[reason]);
});
test("no detail events before LINE verification", async t => {
  const {logs}=await simulate(t,1,"wrong");
  assert.equal(logs.length,1);
  assert.equal(logs[0].calls,0);
});
test("sensitive identifiers, credentials and unsupported words never pass through", () => {
  for(const raw of ["鈴木花子","さとうたろう","佐藤 太郎","090 1234 5678","北海道札幌市中央区南１条西２丁目","jane@example.com","Bearer Ab1C2","sk-proj-Secret","LINE ID: driver32","氏名：スズキ","https://example.org/ABC"]) {
    assert.match(redact(raw),/非表示/);
    assert.doesNotMatch(redact(raw),/鈴木|花子|さとう|たろう|佐藤|太郎|090|1234|北海道|札幌|中央区|jane|example|Ab1|Secret|driver|スズキ|ABC/);
  }
});
test("reassemble a long cached result under the original diagnosis ID", t => {
  const logs=[], id="a5b8df5f-c9ed-4576-a8f5-8de716c120d0";
  t.mock.method(console,"info",(tag,x)=>{
    logs.push(JSON.parse(x));
  });
  const text="子どもの送迎。".repeat(500)+"住所：東京都中央区";
  logDiagnosis({id:"new",calls:0,status:"cached",nanoUSD:0},Date.now(),settings({}),
    {answers:{otherRequest:text},baseline:{candidates:[]},rejected:{}},
    {checks:{diagnosisId:id},result:{recommendations:[{rank:1,reason:text}]}});
  assert.ok(logs.length>8);
  assert.ok(logs.every(x=>x.id===id && x.requestId==="new" && Buffer.byteLength(JSON.stringify(x))<3700));
  assert.equal(readSection(logs.reverse(),"recommendations")[0].reason,redact(text));
  assert.doesNotMatch(JSON.stringify(logs),/東京都/);
});
test("logging failure must not prevent returning the diagnosis", () => {
  assert.doesNotThrow(()=>logDiagnosis({},NaN,{},{}));
});


test("domestic brand default respects explicit foreign requests and hard requirements", () => {
  const input = {requiredSeats:4};
  assert.ok(match(input).candidates.every(c => isDomesticMaker(c.maker)));
  assert.ok(match({...input,otherRequest:"BMW希望"}).candidates.some(c => c.maker==="BMW"));
  assert.ok(match({...input,otherRequest:"ゴルフが気になる"}).candidates.some(c => c.maker==="フォルクスワーゲン"));
  assert.ok(match({...input,otherRequest:"BMWは不要"}).candidates.every(c => isDomesticMaker(c.maker)));
  assert.ok(match({...input,otherRequest:"今のBMWから乗り換えたい"}).candidates.every(c => isDomesticMaker(c.maker)));
  const rows=diagnosisRows.filter(c=>c.maker==="BMW");
  assert.ok(match(input, {}, rows).candidates.length>0);
});
test("Goo-net photo must match model and authorized catalogue host", async () => {
  const {extractCatalogPhotos,catalogPhotoFor}=await import("../app/api/_lib/vehiclePhoto.js");
  const html = "<a href='/catalog/HONDA/NBOX/'><p class='model'>Ｎ−ＢＯＸ</p></a>" +
    "<a href='/catalog/HONDA/NBOX/'><img data-original='https://catalogphoto.goo-net.com/catalog/photo/m/123_202607.jpg'></a>" +
    "<a href='/catalog/HONDA/FIT/'><p class='model'>フィット</p><img data-original='https://invalid.example/fit.jpg'></a>";
  const plus = "<a href='/catalog/HONDA/NBOX_PLUS/'><p class='model'>Ｎ−ＢＯＸ＋</p><img data-original='https://catalogphoto.goo-net.com/catalog/photo/m/456_202607.jpg'></a>";
  const photos=extractCatalogPhotos(html+plus,"HONDA");
  assert.equal(catalogPhotoFor(photos,"N-BOX").imageUrl,"https://catalogphoto.goo-net.com/catalog/photo/m/123_202607.jpg");
  assert.equal(catalogPhotoFor(photos,"N-BOX+").imageUrl,"https://catalogphoto.goo-net.com/catalog/photo/m/456_202607.jpg");
  assert.equal(catalogPhotoFor(photos,"N-BOXカスタム"),null);
  assert.equal(catalogPhotoFor(photos,"フィット"),null);
  const conflict=extractCatalogPhotos(html+html.replaceAll("/NBOX/","/SECOND/").replace("123_","999_"),"HONDA");
  assert.equal(catalogPhotoFor(conflict,"N-BOX"),null);
});

test("saved questionnaire migration combines choices and keeps old result answers editable", async () => {
  const {migrateDiagnosisForm, ownedCarsComplete} = await import("../app/diagnosisFormMigration.js");
  const old = {
    ownedCars: [{id:"car-1", model:"フィット", mainDriver:"自分", bodyType:"普通車 コンパクトカー"}],
    replacementReasons: ["古くなった","塗装や外装の劣化","維持費が高い"],
    desiredBodyTypes: ["普通車 EV・HV"],
    desiredConditions: ["ノーマル系","シンプル","4WD"],
    avoidBodyTypes: ["普通車 EV・HV","普通車 SUV"],
    avoidConditions: ["ハイブリッド・EV"],
  };
  const migrated = migrateDiagnosisForm(old);
  assert.deepEqual(migrated.ownedCars, [{id:"car-1", model:"フィット",mainDriver:"自分"}]);
  assert.ok(ownedCarsComplete(migrated.ownedCars));
  assert.equal(ownedCarsComplete([{model:"  "}]),false);
  assert.deepEqual(migrated.replacementReasons, ["古くなった・外装の劣化","維持費が高い"]);
  assert.deepEqual(migrated.desiredBodyTypes, ["特にこだわらない"]);
  assert.deepEqual(migrated.desiredConditions, ["シンプル・ノーマル系","4WD","燃費が良い"]);
  assert.deepEqual(migrated.avoidBodyTypes, []);
  assert.deepEqual(migrated.avoidConditions, ["ハイブリッド・EV"]);
  assert.deepEqual(migrateDiagnosisForm(migrated), migrated);
  assert.deepEqual(migrateDiagnosisForm({...old,desiredBodyTypes:["普通車 EV・HV","普通車 セダン"]}).desiredBodyTypes,["普通車 セダン"]);
});

test("fuel economy preference does not become a mandatory body or power type", () => {
  const input = {requiredSeats:4,desired:{typeKeys:["普通車 セダン"],weightedPreferences:[{label:"燃費が良い",weight:70}]}};
  const r=match(input).candidates;
  const baseline=match({...input,desired:{typeKeys:["普通車 セダン"]}}).candidates;
  assert.deepEqual(new Set(r.map(c=>c.maker+"|"+c.model)),new Set(baseline.map(c=>c.maker+"|"+c.model)));
  assert.ok(r.some(c=>c.options.some(v=>["HV系","EV","PHEV"].includes(v.power))));
  assert.ok(r.some(c=>c.options.some(v=>!["HV系","EV","PHEV"].includes(v.power))));
});

test("merged comfort and fuel options, mandatory impression response and child age projection", async () => {
  const {migrateDiagnosisForm, IMPRESSION_OPTIONS} = await import("../app/diagnosisFormMigration.js");
  const {lifeStage} = await import("../app/api/_lib/diagnosisEngine.js");
  assert.equal(IMPRESSION_OPTIONS.length, 3);
  const form=migrateDiagnosisForm({desiredConditions:["燃費が良い","低燃費・HV","乗り心地が良い","静粛性が高い"],impressionPriority:IMPRESSION_OPTIONS[1],avoidBodyTypes:["普通車 SUV"]});
  assert.deepEqual(form.desiredConditions,["燃費が良い","乗り心地・静粛性"]);
  assert.equal(form.impressionPriority,IMPRESSION_OPTIONS[1]);
  assert.deepEqual(form.avoidBodyTypes,[]);
  const {drivers,passengers} = lifeStage({driverAges:["60〜69歳","80歳以上"],passengerAges:["0歳","5歳","中学生","60〜69歳"]});
  assert.deepEqual(drivers[0], {now:"60〜69歳",in3:"63〜72歳",in5:"65〜74歳",in10:"70〜79歳"});
  assert.equal(drivers[1].in10,"90歳以上");
  assert.equal(passengers[0].in3,"3歳");
  assert.equal(passengers[1].in5,"10歳");
  assert.equal(passengers[2].in10,"約22〜25歳");
  assert.deepEqual(passengers[3],drivers[0]);
});
test("impression preference reaches AI and the safe diagnostic log", async t => {
  const {IMPRESSION_OPTIONS}=await import("../app/diagnosisFormMigration.js");
  const input={...four, desired:{...four.desired,impressionPriority:IMPRESSION_OPTIONS[2]}};
  const {requests,logs}=await simulate(t,1,"audit",input);
  assert.equal(JSON.parse(requests[0].input).answers.desired.impressionPriority,IMPRESSION_OPTIONS[2]);
  assert.equal(readSection(logs,"questions").Q3.impressionPriority,IMPRESSION_OPTIONS[2]);
});

test("two older drivers replacing Spacia receive life-stage context and current-car categories", async t => {
  const {IMPRESSION_OPTIONS}=await import("../app/diagnosisFormMigration.js");
  const input={requiredSeats:2,driverAges:["60〜69歳","70〜79歳"],passengerAges:["70〜79歳","60〜69歳"],
    household:{replacementTarget:{model:"スペーシア"},retainedCars:[{model:"ジムニー"}],replacementReasons:["デザインに飽きた"],replacementReasonMemo:"色に飽きた"},
    desired:{typeKeys:["特にこだわらない"],weightedPreferences:["運転しやすい","室内が広い","荷室が広い","安全性能","4WD","燃費が良い"].map(label=>({label})),impressionPriority:IMPRESSION_OPTIONS[0]},
    avoid:{conditions:["商用車っぽい車","輸入車"]}};
  const {requests,result,logs}=await simulate(t,1,"audit",input);
  const payload=JSON.parse(requests[0].input);
  assert.equal(payload.currentVehicles.replacing.model,"スペーシア");
  assert.ok(payload.currentVehicles.replacing.categories.includes("軽自動車 スライドドア"));
  assert.equal(payload.currentVehicles.keeping[0].model,"ジムニー");
  assert.equal(payload.lifeStage.drivers[1].in10,"80〜89歳");
  assert.equal(payload.lifeStage.passengers[0].in5,"75〜84歳");
  assert.match(requests[0].instructions,/順位とscoreに反映/);
  assert.equal(result.futureAdvice, "【3年後】\n"+futureAdvice.in3+"\n【5年後】\n"+futureAdvice.in5+"\n【10年後】\n"+futureAdvice.in10);
  assert.ok(result.recommendations.every(r=>!("futureFit" in r)));
  assert.equal(readSection(logs,"futureAdvice"),redact(result.futureAdvice));
  assert.match(requests[0].instructions,/大型SUV等を広い・燃費が良いだけで首位に置かない/);
});

test("catalogue document charset wins over unrelated script charsets", async t=>{
  const {GET}=await import("../app/api/vehicle-photo/route.js");
  const url="https://catalogphoto.goo-net.com/catalog/photo/m/10101004_202609.jpg";
  const html=Buffer.concat([
    Buffer.from(`<meta http-equiv="Content-Type" content="text/html; charset=EUC-JP"><script charset="UTF-8"></script><script charset="Shift_JIS"></script><a href="/catalog/TOYOTA/CROWN/"><p class="model">`),
    Buffer.from("a5afa5e9a5a6a5f3","hex"),
    Buffer.from(`</p></a><a href="/catalog/TOYOTA/CROWN/"><img data-original="${url}"></a>`),
  ]);
  t.mock.method(globalThis,"fetch",async u=>u.endsWith("/TOYOTA/")?new Response(html):new Response(null,{status:503}));
  const lookup=async(maker,model)=>(await GET(new Request("https://example.test/?"+new URLSearchParams({maker,model})))).json();
  assert.equal((await lookup("トヨタ","クラウン！")).imageUrl,url);
  assert.equal((await lookup("トヨタ","クラウン架空")).imageUrl,null);
  assert.equal((await lookup("ホンダ","フリード架空")).imageUrl,null);
  assert.match((await lookup("ホンダ","フリード")).imageUrl,/\/10202030_\d+\.jpg$/);
  assert.equal((await lookup("トヨタ","フリード")).imageUrl,null);
});

test("catalog fuel displays only the selected specification and cycle", async () => {
  const {render} = await import("../app/api/_lib/diagnosisEngine.js");
  const car = code => diagnosisRows.find(v => v.code === code);
  const options = [car("6AA-AZSH21"), car("6BA-JF5"), {...car("6BA-JF5"), seats: 8}];
  const display = variant => render([{options}], [{id:0,variant,reason:"比較"}], {requiredSeats:2}).result.recommendations[0].catalogFuel;
  assert.equal(display(0),"WLTC 18.2 km/L");
  assert.match(display(1),/^JC08 [0-9.]+ km\/L$/);
  assert.equal(display(2),"");
});

test("additional dimensions do not cross generations or related models", () => {
  const values = (model, code) => comparison({model,code}).values;
  assert.equal(values("セレナ","6AA-GC28").全幅,1695);
  assert.equal(values("セレナ","6AA-GFC28").全幅,1715);
  assert.equal(values("セレナ","DAA-HC27").全幅,undefined);
  assert.equal(values("アルファード","6AA-AAHH40W").室内幅,1660);
  assert.equal(values("ヤリス","5BA-KSP210").全長,3950);
  assert.equal(values("ノート","6AA-E13").最小回転半径,4.9);
  assert.equal(values("MAZDA2","5BA-DJLFS").室内高,1210);
  assert.equal(values("デミオ","5BA-DJLFS").室内高,undefined);
});

test("catalogue spacing variations retain manufacturer and exact model", async () => {
  const {GET}=await import("../app/api/vehicle-photo/route.js");
  const result = await GET(new Request("https://test.invalid/?maker=マツダ&model=MAZDA2"));
  assert.match((await result.json()).imageUrl,/\/10252032_202512\.jpg$/);
});

test("second-row layouts follow generation and capacity", () => {
  const row = (model, code, seats) => comparison({model,code,seats}).values["2列目"];
  assert.match(row("フリード","5BA-GT1",7),/ベンチ/);
  assert.match(row("フリード","5BA-GT1",6),/独立/);
  assert.match(row("ステップワゴン","6AA-RP8",7),/独立/);
  assert.match(row("ステップワゴン","5BA-RP6",8),/ベンチ/);
  assert.equal(row("ステップワゴン","DBA-RP1",7),undefined);
});

test("validate the comparison and the benefit before combining them", async t => {
  const {result} = await simulate(t, 1, "opening");
  assert.equal(result.recommendations[0].reason,"同じ人数でも運転の場面で選び方が変わります。毎日の使い方に合わせます。");
  assert.doesNotMatch(result.recommendations[1].reason,/99人/);
});

test("manufacturer knowledge is scoped to model, generation, seats and drive", async () => {
  const {vehicleKnowledge} = await import("../app/api/_lib/diagnosisEngine.js");
  const rows = (await import("../data/vehicle-knowledge.json",{with:{type:"json"}})).default;
  const matched = new Set(diagnosisRows.flatMap(vehicleKnowledge));
  assert.equal(matched.size,rows.length);
  for (const row of rows) {
    assert.match(row.url,/^https:\/\//);
    assert.ok(row.codes.every(code=>diagnosisRows.some(car=>car.code===code && vehicleKnowledge(car).includes(row))));
  }
  const notes = car => vehicleKnowledge(car).map(r=>r.note).join("");
  const noah = diagnosisRows.find(c=>c.model==="ノア" && c.code==="6AA-ZWR90W" && c.seats===7);
  assert.match(notes(noah),/停車中/);
  for (const patch of [{seats:8},{model:"ヴォクシー"},{maker:"ホンダ"},{code:"DAA-ZWR80G"}])
    assert.doesNotMatch(notes({...noah,...patch}),/停車中/);
  const hustler = diagnosisRows.find(c=>c.model==="ハスラー" && c.drive==="A" && /MR52S/.test(c.code));
  assert.match(notes(hustler),/スノーモード/);
  assert.doesNotMatch(notes({...hustler,drive:"F"}),/スノーモード/);
  assert.doesNotMatch(notes(diagnosisRows.find(c=>c.code==="6AA-MXWH60")),/回生ブースト/);
});

test("knowledge is shared across matching variants and sent without URLs or tools", async t => {
  const {requests,result}=await simulate(t,1,"ok",{requiredSeats:7,desired:{typeKeys:["普通車 ミニバン"]}});
  assert.equal(result.mode,"ai");
  assert.equal(requests.length,1);
  assert.equal(requests[0].tools,undefined);
  const {insights,options,specs}=JSON.parse(requests[0].input);
  const entry=insights.find(([id,,text])=>options[id][2]==="ノア" && text.includes("停車中"));
  assert.ok(entry);
  assert.ok(entry[1].every(i=>specs[options[entry[0]][3][i]][1]===7));
  assert.ok(insights.every(([id,variants,note])=>variants.every(i=>options[id][3][i]!==undefined) && !note.includes("https://")));
});

test("engineering figures require the precise source row and drivetrain", async () => {
  const {engineering}=await import("../app/api/_lib/diagnosisEngine.js");
  const kei=diagnosisRows.find(c=>c.model==="Kei" && c.code==="CBA-HN22S");
  assert.equal(engineering(kei)["車両重量kg"],760);
  assert.equal(engineering({...kei,drive:"A"}),undefined);
  const yaris=diagnosisRows.find(c=>c.model==="ヤリス" && c.code==="5BA-KSP210");
  assert.equal(engineering(yaris)["最大トルクNm"],92);
  assert.equal(engineering({...yaris,model:"ヤリスクロス"})?.["最大トルクNm"],undefined);
  assert.equal(engineering({...yaris,code:"unknown"}),undefined);
});

test("multiple wishes and free text select evidence without ranking points", async () => {
  const {consultation}=await import("../app/api/_lib/diagnosisEngine.js");
  const a=consultation({otherRequest:"坂道での合流と保育園送迎",desired:{weightedPreferences:[{label:"荷室が広い"}]}});
  assert.ok(a.mechanical && a.relevant("乗降グリップ") && a.relevant("荷室") && a.relevant("ターボ"));
  assert.equal(consultation({otherRequest:"送迎"}).mechanical,false);
});

test("equivalent variants retain Corolla evidence without borrowing from another code",async()=>{
  const {vehicleKnowledge}=await import("../app/api/_lib/diagnosisEngine.js");
  const all=match({requiredSeats:1,otherRequest:"外車も検討"}).candidates;
  for(const name of ["カローラスポーツ","カローラツーリング"])
    assert.ok(all.find(c=>c.model===name).options.some(c=>vehicleKnowledge(c).length));
});

test("school run catalogue lookup does not require maker HTML",async()=>{
  const {GET}=await import("../app/api/vehicle-photo/route.js");
  for (const [maker,model,id] of [["スズキ","エブリイワゴン","10552011"],["ダイハツ","タント","10502014"]]) {
    const {imageUrl}=await (await GET(new Request("https://test.invalid/?"+new URLSearchParams({maker,model})))).json();
    assert.ok(imageUrl.includes("/"+id+"_"));
  }
});

test("all manufacturer power ratings resolve only on documented vehicles", async () => {
  const {ratings}= (await import("../data/comparison.json",{with:{type:"json"}})).default;
  const {engineering}=await import("../app/api/_lib/diagnosisEngine.js");
  for (const entry of ratings) for (const code of entry.codes) {
    const row=diagnosisRows.find(c=>c.maker===entry.maker&&c.model===entry.model&&c.code===code);
    assert.ok(row);
    assert.equal(engineering(row)["最高出力kW"],entry.values["最高出力kW"]);
    assert.ok(entry.values["最大トルクNm"]>0);
    assert.match(entry.url,/^https:\/\//);
    assert.equal(engineering({...row,maker:"不一致"})?.["最高出力kW"],undefined);
  }
});

test("broad selection sends no vehicle points or unrelated power specs",async t=>{
  const {requests,result}=await simulate(t,1,"ok",{requiredSeats:4,otherRequest:"保育園の送迎",desired:{weightedPreferences:[{label:"室内が広い",weight:85}]}});
  const payload=JSON.parse(requests.at(-1).input);
  assert.equal(result.mode,"ai");
  assert.ok(payload.insights.every(x=>!x[2].startsWith("engine ")));
  assert.deepEqual(payload.answers.desired.weightedPreferences,[{label:"室内が広い"}]);
  assert.ok(payload.guide.some(t=>t.includes("最後列")));
  assert.ok(payload.guide.some(t=>t.includes("介助")));
});

test("cross-model claims, repeated openings and seat directions are isolated", async t=>{
  const {result}=await simulate(t,1,"crossModel");
  assert.equal(result.mode,"ai");
  assert.equal(result.recommendations.length,5);
  assert.match(result.recommendations[0].reason,/同じ条件/);
  for(const car of result.recommendations.slice(1))
    assert.doesNotMatch(car.reason,/同じ条件|5ナンバー|車種区分|荷室側/);
});

test("passing evidence and variant-specific design notes stay separate", async () => {
  const {consultation,vehicleKnowledge}=await import("../app/api/_lib/diagnosisEngine.js");
  assert.equal(consultation({otherRequest:"高速合流での加速"}).merging,true);
  assert.equal(consultation({otherRequest:"高速合流と発進の両方"}).merging,false);
  const notes = code => diagnosisRows.filter(c=>c.code.endsWith("-"+code)).flatMap(vehicleKnowledge).map(r=>r.note).join("");
  assert.match(notes("ZC33S"),/直噴ターボ/);
  assert.doesNotMatch(notes("ZC32S"),/直噴ターボ/);
  assert.match(notes("LA850S"),/床下/);
  assert.doesNotMatch(notes("LA150S"),/床下/);
});

test("compressed ranking preserves all answers, variant facts and selected knowledge", async () => {
  const capture = async (answers, config) => {
    let input;
    await assert.rejects(recommend(answers, match(answers), config, {calls:0}, async (_, body) => {
      input = JSON.parse(body.input);
      throw new Error("CAPTURED");
    }), /^Error: CAPTURED$/);
    return input;
  };
  for (const otherRequest of ["", "送迎 荷物 室内 燃費 走り 安全 雪道 旅行 駐車 デザイン 予算"]) {
    const answers = {requiredSeats:4, otherRequest};
    const config = {...settings({}), calls:1};
    const raw = await capture(answers, {...config, inputCap:500000});
    const {makerNames, powerNames, ...packed} = await capture(answers, config);
    assert.ok(makerNames?.length && powerNames?.length);
    for (const row of packed.options) row[1] = makerNames[row[1]];
    for (const row of packed.specs) row[3] = powerNames[row[3]];
    assert.ok(raw.insights.length > 0);
    assert.deepEqual(packed, raw);
  }
});

test("only the comparison preview separates advice; ranking survives an advice outage", async () => {
  const env = {VERCEL_ENV:"preview", VERCEL_GIT_COMMIT_REF:"feat/life-advice"};
  assert.equal(settings({...env, VERCEL_ENV:"production"}).calls,1);
  assert.equal(settings({...env, VERCEL_GIT_COMMIT_REF:"other"}).calls,1);
  const answers = {...four, driverAges:["30〜39歳"], passengerAges:["0歳","2歳","5歳","10歳"]};
  let expected;
  for (const mode of ["combined","parallel","failure","age","partial","repeat"]) {
    const meter = {calls:0}, combined = mode === "combined";
    const started = [];
    const {result} = await recommend(answers, match(answers), settings(combined ? {} : env), meter, async (_,body) => {
      const data = JSON.parse(body.input), name = body.text.format.name;
      started.push(name);
      let value;
      if (name === "ranking") {
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(started.length,combined ? 1 : 2);
        assert.equal(!!body.text.format.schema.properties.futureAdvice,combined);
        const picks = data.options.slice(0,5).map(([id],i)=>({
          id,variant:0,score:95-i,decidingFactor:"",reason:"選ぶ理由"+i+"です。"
        }));
        value = combined ? {picks,futureAdvice} : {picks};
      } else {
        assert.equal(name,"lifestyle");
        assert.equal(data.options,undefined);
        assert.deepEqual(data.timeline[2].passengers.map(p=>p.then),["10歳","12歳","15歳","20歳"]);
        if (mode==="failure") throw new Error("PROVIDER");
        assert.deepEqual(body.text.format.schema.required, ["trajectory","in3","in5","in10"]);
        value = {trajectory:"表示しない要約", ...futureAdvice};
        if (mode==="age") Object.keys(futureAdvice).forEach(k=>value[k]="13歳です。");
        if (mode==="partial") value.in5="13歳です。";
        if (mode==="repeat") {
          value.in5 = value.in3 + "新車を選ぶ基準も変わります。";
        }
      }
      return {status:"completed",usage:{input_tokens:100,output_tokens:300},
        output:[{type:"message",role:"assistant",content:[{type:"output_text",text:JSON.stringify(value)}]}]};
    });
    assert.equal(meter.calls,combined ? 1 : 2);
    assert.equal(meter.input,combined || mode==="failure" ? 100 : 200);
    assert.equal(!!meter.uncertain,mode==="failure");
    if (combined) expected=result;
    assert.deepEqual(result.recommendations,expected.recommendations);
    if (mode==="repeat") {
      assert.equal(result.futureAdvice, "【3年後】\n"+futureAdvice.in3+"\n【5年後】\n購入する車を選ぶ基準も変わります。\n【10年後】\n"+futureAdvice.in10);
    } else if (mode==="partial") {
      assert.deepEqual(meter.adviceIssues,{in5:"AGE"});
      assert.equal(result.futureAdvice, "【3年後】\n"+futureAdvice.in3+"\n【10年後】\n"+futureAdvice.in10);
    } else {
      assert.equal(result.futureAdvice,mode==="failure" || mode==="age" ? "" : expected.futureAdvice);
    }
    if (mode==="failure") assert.equal(meter.adviceFailure,"PROVIDER");
  }
});
