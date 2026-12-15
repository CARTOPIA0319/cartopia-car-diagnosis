import db from "../../../data/vehicle-specs.json" with { type: "json" };
import { DOMESTIC_MODEL_DICTIONARY as dictionary } from "./domesticModelDictionary.js";
import { getMakerByKey, resolveMakerName } from "./makerDictionary.js";

export const norm = (s) =>
  String(s ?? "")
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s・‐\-_.／/]/g, "");
const makerOf = (s) =>
  /^(ベンツ|メルセデス|MERCEDESBENZ)$/i.test(norm(s))
    ? "メルセデス・ベンツ"
    : resolveMakerName(s) || s;
const types = {
  "slide-door": "スライドドア",
  standard: "スタンダード",
  sporty: "スポーティ",
  truck: "トラック",
  suv: "SUV",
  compact: "コンパクトカー",
  minivan: "ミニバン",
  sedan: "セダン",
  "station-wagon": "ステーションワゴン",
  "van-truck": "バン・トラック",
};
const aliases = new Map();
for (const entry of dictionary) {
  const maker = getMakerByKey(entry.makerKey).makerName;
  for (const name of entry.aliases) {
    const key = norm(maker + name);
    aliases.set(
      key,
      aliases.has(key) && aliases.get(key) !== entry ? null : entry,
    );
  }
}

// Only identify explicit families. Unclassified rows stay available for coverage review.
function classify(maker, name, code, kei) {
  let label = name.replace(/\s*\*\d*$/, "");
  if (maker === "レクサス")
    label = label.replace(/^([A-Z]{2})\s*\d{3}.*$/, "$1");
  if (label === "クラウン" && /SH35$/.test(code))
    label = "クラウンクロスオーバー";
  if (label === "クラウン" && /W$/.test(code)) return;
  const localized = {
    ホンダ: {
      VEZEL: "ヴェゼル",
      GRACE: "グレイス",
      SHUTTLE: "シャトル",
      VAMOS: "バモス",
      "FREED+": "フリード＋",
      NBOXSLASH: "N-BOXスラッシュ",
      NBOXJOY: "N-BOX",
    },
    三菱: {
      DELICAMINI: "デリカミニ",
      EKSPACE: "eKスペース",
      EKWAGON: "eKワゴン",
    },
  };
  label = localized[maker]?.[norm(label)] || label;
  if (
    maker === "スズキ" &&
    label === "ジムニー" &&
    !kei &&
    /JB(43|74)W$/.test(code)
  )
    label = "ジムニーシエラ";
  if (maker === "三菱" && label === "デリカ" && /-CV[125]W$/.test(code))
    label = "デリカD:5";
  const entry = aliases.get(norm(maker + label));
  if (entry && (entry.vehicleClass === "kei") === kei)
    return [entry.modelName, entry.types, entry.key, entry.aliases];
  if (maker === "トヨタ" && label === "bZ4X") return [label, ["suv"]];
  if (maker === "日産" && label === "サクラ") return [label, ["standard"]];
  if (maker === "日産" && label === "リーフ") return [label, ["compact"]];
  if (
    maker === "BMW" &&
    /^BMW [357]\d\d[id](?: xDrive)?(?: Touring)?$/i.test(label)
  )
    return [
      label[4] + "シリーズ",
      [/Touring/i.test(label) ? "station-wagon" : "sedan"],
    ];
  // Anchor each rule to a manufacturer and an explicit series boundary.
  if (maker === "BMW" && /^BMW X[1-7]\b/.test(label))
    return [label.slice(4, 6), ["suv"]];
  if (maker === "メルセデス・ベンツ" && /^GL[ABCES]? *\d{3}/.test(label))
    return [label.match(/^GL[ABCES]?/)[0], ["suv"]];
  if (maker === "ボルボ") {
    const series = norm(label).replace(/^ボルボ/, "");
    if (/^XC(40|60|90)$/.test(series)) return [series, ["suv"]];
    if (/^S(40|60|80|90)$/.test(series)) return [series, ["sedan"]];
    if (/^V(50|60|70|90)$/.test(series)) return [series, ["station-wagon"]];
  }
  if (
    maker === "ジープ" &&
    /^(グランド チェロキー|コマンダー|コンパス|チェロキー|ラングラー|レネゲード)$/.test(
      label,
    )
  )
    return [label, ["suv"]];
  if (maker === "フォルクスワーゲン") {
    if (/^Polo\b/i.test(label)) return ["ポロ", ["compact"]];
    if (/^Tiguan\b/i.test(label)) return ["ティグアン", ["suv"]];
    if (/^Golf (?:[12]\.|GTI|R\b)/.test(label) && !/Variant/i.test(label))
      return ["ゴルフ", ["compact"]];
  }
  if (maker === "ポルシェ") {
    const series = label.match(/^(911|Cayenne|Macan)\b/);
    if (series)
      return [
        { 911: "911", Cayenne: "カイエン", Macan: "マカン" }[series[1]],
        [series[1] === "911" ? "sporty" : "suv"],
      ];
  }
  if (
    maker === "ランドローバー" &&
    /^(ディスカバリー( ?スポーツ|4)?|レンジローバー( ?スポーツ| ?イヴォーク| ?ヴェラール)?|フリーランダー 2|ディフェンダー.*)$/.test(
      label,
    )
  )
    return [
      label.replace(/ディフェンダー.*/, "ディフェンダー").replace(/ /g, ""),
      ["suv"],
    ];
  if (maker === "プジョー") {
    if (/^(2008|3008|5008)$/.test(label)) return [label, ["suv"]];
    if (/^(207|208)$/.test(label)) return [label, ["compact"]];
  }
  if (maker === "アウディ" && /^Q[23578]\b/.test(label))
    return [label.slice(0, 2), ["suv"]];
  if (
    maker === "アウディ" &&
    /^A[46]\b/.test(label) &&
    !/\/| A[46] |allroad/i.test(label)
  )
    return [
      label.slice(0, 2),
      [/Avant/i.test(label) ? "station-wagon" : "sedan"],
    ];
  if (
    maker === "メルセデス・ベンツ" &&
    /^[CES] ?\d{3}( d)?( 4MATIC)?( ステーションワゴン)?$/i.test(label)
  )
    return [
      label[0] + "クラス",
      [label.includes("ワゴン") ? "station-wagon" : "sedan"],
    ];
}

// Supplement only the applicable series covered by the door chapters.
function doors(maker, model, code, body) {
  const chapter =
    maker === "トヨタ" &&
    [
      ["プリウス", /^6AA-(MXWH6[05]|ZVW6[05])$/, "prius/2301", false],
      ["シエンタ", /^6AA-MXPL1[025]G$/, "sienta/2207", true],
      ["ノア", /^6AA-ZWR9[05]W$/, "noah/2201", true],
      ["ヴォクシー", /^6AA-ZWR9[05]W$/, "voxy/2201", true],
    ].find(([name, re]) => name === model && re.test(code));
  if (chapter)
    return {
      slide: chapter[3],
      doorSource: {
        title: model + " 取扱説明書・ドアの開閉",
        url:
          "https://manual.toyota.jp/" +
          chapter[2] +
          "/hev/ja_JP/contents/vhch03se020401.php",
      },
    };
  return { slide: body.includes("slide-door") ? true : null };
}
export const cars = [];
export const missing = new Set();
for (const [maker, name, code, seats, drive, kei, power, refs] of db.specs) {
  const family = classify(maker, name, code, kei);
  if (!family || (kei && seats > 4)) {
    missing.add(maker + " " + name);
    continue;
  }
  const [model, body, key, other = []] = family;
  const tags = body.map((t) => (kei ? "軽自動車 " : "普通車 ") + types[t]);
  if (!kei && ["EV", "HV系", "PHEV"].includes(power))
    tags.push("普通車 EV・HV");
  const [index, sheet, row, variant] = refs.at(-1);
  const { year, url, imported } = db.sources[index];
  const title = row
    ? `国土交通省 自動車燃費一覧（${year}年公表）加工・${sheet} ${row}${sheet === "PDFページ" ? "" : "行"}`
    : maker + " 主要諸元表";
  cars.push({
    maker,
    name,
    model,
    key,
    other,
    code,
    seats,
    drive,
    tags,
    power,
    variant,
    source: { url, title },
    imported,
    ...doors(maker, model, code, body),
  });
}

export function coverage(inventory) {
  const known = new Set(cars.map((c) => c.key));
  return {
    years: [...new Set(db.sources.map((x) => x.year))].sort(),
    groups: db.specs.length,
    conflicts: db.conflicts.length,
    unparsed: db.sources.filter((x) => !x.groups).map((x) => x.url),
    makers: new Set(cars.map((c) => c.maker)).size,
    models: new Set(cars.map((c) => c.maker + c.model)).size,
    eligibleRows: cars.length,
    missingDictionary: dictionary
      .filter((x) => !known.has(x.key))
      .map((x) => x.key),
    missingInventory: [
      ...new Set(
        inventory
          .map((v) => v.makerName + " " + v.carName)
          .filter(
            (x) =>
              !cars.some((c) =>
                [c.name, c.model, ...c.other].some(
                  (n) => norm(c.maker + n) === norm(x),
                ),
              ),
          ),
      ),
    ],
    unresolved: [...missing],
    unavailable: {
      grade: "未確認",
      salesPeriod: "未確認",
      equipment: "未確認",
      slideUnknown: cars.filter((c) => c.slide === null).length,
    },
    importedRows: cars.filter((c) => c.imported).length,
    byPower: Object.fromEntries(
      [...new Set(cars.map((c) => c.power))].map((p) => [
        p,
        cars.filter((c) => c.power === p).length,
      ]),
    ),
    byMaker: Object.fromEntries(
      [...new Set(cars.map((c) => c.maker))].map((m) => [
        m,
        [...new Set(cars.filter((c) => c.maker === m).map((c) => c.model))],
      ]),
    ),
  };
}

const strings = (a) =>
  Array.isArray(a) ? a.filter((x) => typeof x === "string" && norm(x)) : [];
export function match(input, profile = {}, rows = cars) {
  const avoid = input.avoid?.none ? {} : input.avoid || {};
  const wanted = input.desired || {};
  const want = strings(wanted.typeKeys).filter((t) => t !== "特にこだわらない");
  const banned = strings(avoid.conditions);
  const prefs = (
    Array.isArray(wanted.weightedPreferences) ? wanted.weightedPreferences : []
  ).map((x) => x?.label);
  const must4 =
    prefs.some((p) => /^(4WD|AWD|四輪駆動)$/i.test(norm(p))) ||
    /(?:4WD|AWD|四輪駆動)(?:が|は)?(?:必須|限定)/i.test(input.otherRequest);
  const mustSlide = /スライドドア(?:が|は)?(?:必須|限定)/.test(
    input.otherRequest,
  );
  const exclude = strings(avoid.manufacturers).map(makerOf).map(norm);
  const excludedModels = strings(avoid.models).map(norm);
  const preferred = strings(wanted.manufacturers).map(makerOf).map(norm);
  const reasons = {};
  const grouped = new Map();
  function reject(c) {
    if (!Number.isInteger(c.seats) || !["A", "F", "R"].includes(c.drive))
      return "根拠不足";
    if (c.seats < input.requiredSeats) return "定員不足";
    if (must4 && c.drive !== "A") return "2WD";
    if (
      exclude.includes(norm(c.maker)) ||
      excludedModels.some((x) =>
        [c.name, c.model, ...c.other].some((n) =>
          norm(c.maker + n).includes(x),
        ),
      )
    )
      return "回避車種";
    if (c.tags.some((t) => strings(avoid.typeKeys).includes(t)))
      return "回避タイプ";
    if (want.length && !c.tags.some((t) => want.includes(t)))
      return "希望タイプ外";
    if (banned.includes("輸入車") && c.imported !== false)
      return "輸入車または区分未確認";
    if (
      banned.includes("ハイブリッド・EV") &&
      !/^(DBA|CBA|ABA|[3456]BA|LDA|3DA)-/.test(c.code)
    )
      return "動力条件外または未確認";
    if ((mustSlide || banned.includes("スライドドア")) && c.slide === null)
      return "ドア未確認";
    if ((mustSlide && !c.slide) || (banned.includes("スライドドア") && c.slide))
      return "ドア条件外";
  }
  for (const c of rows) {
    const why = reject(c);
    if (why) {
      reasons[why] = (reasons[why] || 0) + 1;
      continue;
    }
    const typeKey = c.tags.find((t) => want.includes(t)) || c.tags[0];
    const k = c.maker + c.model;
    const options = grouped.get(k) || [];
    options.push({ ...c, typeKey });
    grouped.set(k, options);
  }
  // All eligible families reach ranking. Choose a real variant within each family.
  const request = norm(input.otherRequest);
  const priority = (c) => [
    request.includes(norm(c.code.split("-")[1])),
    /220系/.test(request) && /-(ARS220|AZSH2[01]|GWS224)$/.test(c.code),
    request.includes(norm(c.name)),
    profile.focus === "room" && c.seats > input.requiredSeats,
    profile.focus === "electric" && ["EV", "PHEV", "HV系"].includes(c.power),
    prefs.includes("スライドドア") && c.slide === true,
    preferred.includes(norm(c.maker)),
    request.includes(norm(c.model)),
  ];
  function compare(a, b) {
    const x = priority(a),
      y = priority(b);
    const i = x.findIndex((v, j) => v !== y[j]);
    return i < 0 ? 0 : Number(y[i]) - Number(x[i]);
  }
  const candidates = Array.from(grouped.values(), (g) => {
    g.sort(compare);
    const variants = new Map();
    for (const car of g) {
      const key = [
        car.typeKey,
        car.seats,
        car.drive,
        car.power,
        car.slide,
      ].join("|");
      if (!variants.has(key)) variants.set(key, car);
    }
    return { ...g[0], options: [...variants.values()] };
  }).sort(compare);
  return { candidates, reasons };
}
