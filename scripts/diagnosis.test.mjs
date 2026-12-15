import { test } from "node:test";
import assert from "node:assert/strict";
import { cars, match, coverage } from "../app/api/_lib/vehicleMatcher.js";
import { POST } from "../app/api/diagnose/route.js";
import {
  settings,
  reserveLua,
  settleLua,
} from "../app/api/_lib/diagnosisBudget.js";
import inv from "../data/inventory.json" with { type: "json" };
import db from "../data/vehicle-specs.json" with { type: "json" };
import { writeFileSync } from "node:fs";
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
  for (const name of ["IS", "A4", "3シリーズ", "Cクラス"])
    assert.ok(
      selected.some((c) => c.model === name),
      name,
    );
  assert.ok(selected.every((c) => c.drive === "A" && c.seats >= 4));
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
test("costs default off and no fixed daily quota", () => {
  assert.equal(settings({}).month, 0);
  assert.equal(settings({}).userDay, 0);
});
async function simulate(t, mode, scenario = "ok") {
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
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    const req = JSON.parse(opts.body);
    requests.push(req);
    if (scenario === "timeout") throw new Error("offline");
    const data = JSON.parse(req.messages[1].content);
    const picks = Array.from({ length: 5 }, (_, id) => ({
      id: scenario === "invalid" ? 999 : id,
      variant: 0,
      score: 90 - id,
      context: id,
      check: id,
      future: 0,
      model: "偽車種",
      reason: "静粛性は最高",
      seats: 99,
    }));
    const value = data.options ? { picks } : { focus: "room", roles: "役割" };
    return Response.json({
      usage: { prompt_tokens: 100, completion_tokens: 50 },
      choices: [{ message: { content: JSON.stringify(value) } }],
    });
  });
  const response = await POST({
    json: async () => ({ idToken: "dummy", diagnosisInput: four }),
  });
  return {
    result: (await response.json()).result,
    status: response.status,
    requests,
    log: logs[0],
    settled,
  };
}
for (const mode of [1, 2])
  test("shared advisor mode " + mode, async (t) => {
    const { result, requests, log, settled } = await simulate(t, mode);
    assert.equal(result.mode, "ai");
    assert.equal(requests.length, mode);
    assert.ok(requests.every((r) => !r.tools));
    assert.equal(
      JSON.parse(requests.at(-1).messages[1].content).options.length,
      match(four).candidates.length,
    );
    assert.equal(log.nanoUSD, 120000 * mode);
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
  const broad = match({ requiredSeats: 2 }).candidates;
  assert.equal(broad.length, report.models);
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
test("unconfigured billing cannot call the advisor", async (t) => {
  const env = process.env;
  process.env = { NEXT_PUBLIC_LIFF_ID: "123-unit", OPENAI_API_KEY: "mock" };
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
