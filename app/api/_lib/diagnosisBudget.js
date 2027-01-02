import { createHash, randomUUID } from "node:crypto";

// Standard short-context rates, nano-USD/token. Never charge reasoning twice.
const provider = Object.freeze({
  model: "gpt-6-luna",
  endpoint: "https://api.openai.com/v1/responses",
  input: 100,
  cached: 10,
  write: 125,
  output: 500,
  inputCap: 60000,
  analysisCap: 2048,
  rankingCap: 16384,
  effort: "medium",
  cacheTTL: "30m",
});
export function quote(config, analysisInput = config.inputCap) {
  const inputs = config.inputCap + (config.calls === 2 ? analysisInput : 0);
  return (
    inputs * Math.max(config.input, config.write, config.cached) +
    (config.rankingCap + (config.calls === 2 ? config.analysisCap : 0)) *
      config.output
  );
}
// All monetary counters are integer nano-USD. Zero means no configured limit.
export function settings(env = process.env) {
  function limit(key, factor = 1) {
    const n = Number(env[key]) * factor;
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  }
  const separateAdvice = env.VERCEL_ENV === "preview" &&
    env.VERCEL_GIT_COMMIT_REF === "feat/life-advice";
  return {
    separateAdvice,
    calls: separateAdvice ? 2 : 1,
    userDay: limit("DIAGNOSIS_USER_DAY"),
    month: limit("DIAGNOSIS_MONTH_USD", 1e9),
    day: limit("DIAGNOSIS_DAY_USD", 1e9),
    ...provider,
    analysisCap: separateAdvice ? 8192 : provider.analysisCap,
  };
}
const hash = (x) => createHash("sha256").update(x).digest("hex");
export async function authenticate({ idToken, accessToken }) {
  const channel = process.env.NEXT_PUBLIC_LIFF_ID?.split("-")[0];
  if (!/^\d+$/.test(channel)) return null;
  const read = async (url, opts = {}) => {
    const r = await fetch(url, {
      ...opts,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return {};
    return r.json();
  };
  let uid;
  if (typeof idToken === "string" && idToken) {
    const data = await read("https://api.line.me/oauth2/v2.1/verify", {
      method: "POST",
      body: new URLSearchParams({ id_token: idToken, client_id: channel }),
    });
    if (
      data.aud === channel &&
      data.iss === "https://access.line.me" &&
      data.exp > Date.now() / 1000
    )
      uid = data.sub;
  } else if (typeof accessToken === "string" && accessToken) {
    const data = await read(
      "https://api.line.me/oauth2/v2.1/verify?access_token=" +
        encodeURIComponent(accessToken),
    );
    if (data.client_id === channel && data.expires_in > 0)
      uid = (
        await read("https://api.line.me/v2/profile", {
          headers: { Authorization: "Bearer " + accessToken },
        })
      ).userId;
  }
  return typeof uid === "string" && /^U[0-9a-f]{32}$/i.test(uid)
    ? hash(channel + uid)
    : null;
}

async function redis(...command) {
  const url = process.env.UPSTASH_REDIS_REST_URL,
    token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("NO_STORE");
  const r = await fetch(url, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(3500),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
  });
  if (!r.ok) throw new Error("STORE");
  const data = await r.json();
  if (data.error) throw new Error("STORE");
  return data.result;
}

// A lock, idempotency key and reservations share one atomic operation across instances.
export const reserveLua = `
if redis.call('exists',KEYS[1])==1 or redis.call('exists',KEYS[2])==1 then return 'busy' end
for i=3,#KEYS do
 local used=tonumber(redis.call('get',KEYS[i]) or '0')
 local amount=i==3 and 1 or tonumber(ARGV[2])
 local limit=tonumber(ARGV[i])
 if limit>0 and used+amount>limit then return 'limit' end
end
redis.call('set',KEYS[1],ARGV[1],'EX',150)
redis.call('set',KEYS[2],ARGV[1],'EX',180)
for i=3,#KEYS do
 redis.call('incrby',KEYS[i],i==3 and 1 or ARGV[2])
 redis.call('expire',KEYS[i],i==5 and 2764800 or 172800)
end
return 'ok'`;
export const settleLua = `
if redis.call('get',KEYS[1])~=ARGV[1] then return 0 end
redis.call('del',KEYS[1])
for i=4,#KEYS do redis.call('decrby',KEYS[i],ARGV[2]) end
if ARGV[3]~='' then redis.call('set',KEYS[2],ARGV[3],'EX',900) end
return 1`;

// Fallback only for an unmetered account when no Redis command could be sent.
// Keep the same lock and answer lifetimes as Redis. Never store raw LINE IDs.
const pending = new Map();
const answers = new Map();
function remember(key, value, seconds) {
  answers.set(key, value);
  setTimeout(() => {
    if (answers.get(key) === value) answers.delete(key);
  }, seconds * 1000).unref();
}

function localTicket(user, fingerprint) {
  const entry = answers.get(fingerprint);
  if (entry?.response) return { status: "cached", response: entry.response };
  if (entry || pending.has(user)) return { status: "busy" };
  const lock = {};
  pending.set(user, lock);
  const unlock = () => {
    if (pending.get(user) === lock) pending.delete(user);
  };
  const timer = setTimeout(unlock, 150000);
  timer.unref();
  remember(fingerprint, lock, 180);
  return {
    status: "ok",
    local: true,
    finish: async (_, response) => {
      clearTimeout(timer);
      unlock();
      if (answers.get(fingerprint) === lock && response?.result?.mode === "ai")
        remember(fingerprint, { response }, 900);
    },
  };
}

export async function reserve(user, input, revision, config) {
  if (!process.env.OPENAI_API_KEY) return { status: "disabled" };
  const stamp = new Date(Date.now() + 9 * 3600000).toISOString();
  const day = stamp.slice(0, 10),
    month = day.slice(0, 7);
  const prefix = "diagnosis:v3:";
  const id = randomUUID();
  const fingerprint = hash(
    JSON.stringify([user, revision, config.calls, input]),
  );
  const limited = config.month || config.day || config.userDay;
  if (!limited && (pending.has(user) || answers.has(fingerprint)))
    return localTicket(user, fingerprint);
  const keys = [
    "lock:" + user,
    "answer:" + fingerprint,
    "count:" + day + user,
    "day:" + day,
    "month:" + month,
  ].slice(0, limited ? 5 : 2).map((k) => prefix + k);
  const amount = quote(config);
  let status;
  try {
    status = await redis(
      "EVAL", reserveLua, keys.length, ...keys, id, amount,
      config.userDay, config.day, config.month,
    );
  } catch (error) {
    const dns = ["ENOTFOUND", "EAI_AGAIN"].includes(error.cause?.code);
    // Timeouts and HTTP failures may follow an accepted lock. Never retry those.
    if (limited || (!dns && error.message !== "NO_STORE")) throw error;
    return localTicket(user, fingerprint);
  }
  if (status === "busy") {
    const raw = await redis("GET", keys[1]);
    if (raw?.startsWith("{"))
      return { status: "cached", response: JSON.parse(raw) };
  }
  return {
    status,
    amount,
    finish: async (cost, response) => {
      const release = cost === null ? 0 : Math.max(0, amount - cost);
      await redis(
        "EVAL",
        settleLua,
        keys.length,
        ...keys,
        id,
        release,
        response ? JSON.stringify(response) : "",
      );
    },
  };
}
