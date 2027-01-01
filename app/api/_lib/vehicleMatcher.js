import knowledge from "../../../data/vehicle-knowledge.json" with { type: "json" };

const byModel = new Map();
for (const entry of knowledge) {
  const key = entry.maker + "|" + entry.model;
  if (!byModel.has(key)) byModel.set(key, []);
  byModel.get(key).push(entry);
}

export function vehicleKnowledge(car) {
  const rows = byModel.get(car.maker + "|" + car.model) ?? [];
  return rows.filter(row => row.codes.includes(car.code) &&
    (!row.seats || row.seats === car.seats) && (!row.drive || row.drive === car.drive));
}

import inventory from "../../../data/inventory.json" with { type: "json" };
import modelDoors from "../../../data/model-doors.json" with { type: "json" };
import db from "../../../data/vehicle-specs.json" with { type: "json" };
import { DOMESTIC_MODEL_DICTIONARY as dictionary } from "./domesticModelDictionary.js";
import { MAKER_DICTIONARY, getMakerByKey, resolveMakerName } from "./makerDictionary.js";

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

// Domestic dictionary has priority. Only exact additional names are classified here.
const extraModels = new Map();
for (const [maker, groups] of Object.entries({
  トヨタ: {
    suv: "ヴァンガード C-HR bZ4Xツーリング クラウンエステート",
    compact:
      "ブレイド ラウム ラクティス bB iQ イスト オーリス カローラルミオン",
    sporty: "GRヤリス GRカローラ コペン",
    sedan: "ベルタ JPN_TAXI SAI カローラアクシオ クラウンセダン コンフォート",
    minivan: "マークXジオ アイシス ウィッシュ グランエース パッソセッテ",
    "van-truck": "プロボックス",
    truck: "ピクシストラック",
    standard: "ピクシスエポック ピクシスジョイ ピクシススペース",
    "slide-door": "ピクシスメガ",
  },
  ホンダ: {
    compact: "Honda_e",
    sedan: "レジェンド インスパイア アコード",
    minivan: "フリードスパイク ジェイド エディックス エリシオン ストリーム",
    suv: "WR-V クロスロード",
    sporty: "CR-Z プレリュード",
    standard: "N-ONE_e:",
    "slide-door": "N-VAN_e: N-BOX＋",
    "station-wagon": "フィットシャトル アコードツアラー エアウェイブ",
  },
  日産: {
    suv: "アリア",
    sedan: "シーマ ティアナ ティーダラティオ",
    standard: "オッティ",
    "station-wagon": "ウィングロード",
    minivan: "プレサージュ",
  },
  スズキ: {
    suv: "eビターラ フロンクス",
    standard: "Kei MRワゴン セルボ",
    "slide-door": "パレット",
    compact: "スプラッシュ バレーノ",
    sedan: "キザシ",
  },
  スバル: { compact: "トレジア", standard: "ルクラ", suv: "レックス ソルテラ" },
  ダイハツ: {
    standard:
      "エッセ ソニカ タントエグゼ テリオスキッド ミラトコット ムーヴコンテ",
    sedan: "アルティス",
    suv: "ビーゴ",
    compact: "クー",
    "station-wagon": "メビウス",
  },
  マツダ: {
    "slide-door": "スクラムバン",
    suv: "CX-7 MX-30",
    sporty: "RX-8",
    minivan: "MPV ビアンテ プレマシー",
    compact: "ベリーサ",
  },
  三菱: {
    standard: "アイ トッポ eKスポーツ eKクロスEV",
    "slide-door": "タウンボックス",
    sporty: "ランサーエボリューション",
    sedan: "ギャラン ディグニティ プラウディア",
    compact: "コルト",
    minivan: "デリカD:3",
  },
  レクサス: { minivan: "LM", sedan: "GS_F IS_F", sporty: "RC_F" },
  フィアット: { compact: "500 500C", suv: "500X 600", minivan: "ドブロ" },
  アバルト: { sporty: "595 595C 695" },
  プジョー: {
    compact: "308",
    sedan: "508",
    minivan: "リフター",
    "station-wagon": "308SW",
  },
  ルノー: {
    compact: "トゥインゴ ルーテシア",
    minivan: "カングー",
    suv: "キャプチャー",
  },
  シトロエン: {
    compact: "C3 C4",
    suv: "C3エアクロス C5エアクロス",
    minivan: "ベルランゴ C4ピカソ C4スペースツアラー",
  },
  ジャガー: { suv: "E-PACE F-PACE", sporty: "F-TYPE XK" },
  アルファロメオ: {
    compact: "MiTo ジュリエッタ",
    suv: "ステルヴィオ トナーレ",
    sedan: "ジュリア",
  },
  ダッジ: { suv: "ナイトロ" },
  クライスラー: { sedan: "300" },
  DS: { suv: "DS_3_クロスバック DS_7", compact: "DS_4" },
}))
  for (const [body, list] of Object.entries(groups))
    for (const token of list.split(" ")) {
      const model = token.replaceAll("_", " ");
      extraModels.set(norm(maker + model), [model, [body]]);
    }

// Only identify explicit families. Unclassified rows stay available for coverage review.
function classify(maker, name, code, kei) {
  let label = name.replace(/\s*\*\d*$/, "");
  if (maker === "レクサス")
    label = label.replace(/^([A-Z]{2})\s*\d{3}.*$/, "$1");
  if (label === "クラウン" && /SH35$/.test(code))
    label = "クラウンクロスオーバー";
  if (maker === "トヨタ" && label === "クラウン") {
    if (code.endsWith("AZSH36W")) label = "クラウンスポーツ";
    if (code.endsWith("AZSH38W")) label = "クラウンエステート";
  }
  if (maker === "マツダ")
    label = label
      .replace(/^MAZDA (?=CX-)/, "")
      .replace(/^MAZDA ROADSTER$/, "ロードスター");
  if (maker === "スズキ") {
    if (label === "ジムニー" && /-JC74W$/.test(code)) label = "ジムニーノマド";
    if (label === "スイフト" && /-ZC3[23]S$/.test(code))
      label = "スイフトスポーツ";
    if (label === "エブリイ" && /-DA(17|64)W$/.test(code))
      label = "エブリイワゴン";
  }
  if (maker === "スバル" && label === "レガシィ") {
    if (/-(BM.|BN9)$/.test(code)) label = "レガシィB4";
    if (/-(BS9|BT5|BRF)$/.test(code)) label = "レガシィアウトバック";
  }
  if (maker === "三菱") {
    if (label === "eK" && /-B3[4578]W$/.test(code)) label = "eKクロス";
    if (label === "eK" && /-B(33|36|11)W$/.test(code)) label = "eKワゴン";
    if (norm(label) === "EKSPACE" && /-B3[4578]A$/.test(code))
      label = "eKクロススペース";
  }

  const localized = {
    ホンダ: {
      インサイトエクスクルーシブ: "インサイト",
      エリシオンプレステージ: "エリシオン",
      シビックハイブリット: "シビック",
      VAMOSHOBIO: "バモス",
      FREED: "フリード",
      ACCORD: "アコード",
      ODYSSEY: "オデッセイ",
      JADE: "ジェイド",
      LEGEND: "レジェンド",
      PRELUDE: "プレリュード",
      NBOXCUSTOM: "N-BOX",
      "NBOX+CUSTOM": "N-BOX＋",
      NWGNCUSTOM: "N-WGN",
      ステップワゴンスパーダ: "ステップワゴン",
      VEZEL: "ヴェゼル",
      GRACE: "グレイス",
      SHUTTLE: "シャトル",
      VAMOS: "バモス",
      "FREED+": "フリード＋",
      NBOXSLASH: "N-BOXスラッシュ",
      NBOXJOY: "N-BOX",
    },
    日産: { DAYZ: "デイズ", ROOX: "ルークス" },
    三菱: {
      ランサーエボ: "ランサーエボリューション",
      EKSPORT: "eKスポーツ",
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
  if (maker === "三菱" && label === "デリカ" && /-CV[1245]W$/.test(code))
    label = "デリカD:5";
  const entry = aliases.get(norm(maker + label));
  if (entry && (entry.vehicleClass === "kei") === kei)
    return [
      maker === "日産" && /^クリッパー(トラック|バン)$/.test(label)
        ? label
        : entry.modelName,
      entry.types,
      entry.key,
      entry.aliases,
    ];
  if (maker === "トヨタ" && label === "bZ4X") return [label, ["suv"]];
  if (maker === "BMW") {
    const b = label.replace(/^BMW /, "");
    const tour = b.match(/^2\d\d[id] (Active|Gran) Tourer/i);
    if (tour)
      return [
        "2シリーズ" +
          (tour[1].toLowerCase() === "gran" ? "グラン" : "アクティブ") +
          "ツアラー",
        ["minivan"],
      ];
    if (/^Z4\b/.test(b)) return ["Z4", ["sporty"]];
    if (/^[35]\d\d[id].*(ツーリン[グク]|Touring)/i.test(b))
      return [b[0] + "シリーズ", ["station-wagon"]];
    if (/^[468]\d\d[id]/.test(b) && !/Turismo/.test(b))
      return [
        b[0] + "シリーズ",
        [/Gran Coupe|グラン *クーペ/i.test(b) ? "sedan" : "sporty"],
      ];
  }
  if (maker === "アウディ") {
    if (/^A[578](?:L)?\b/.test(label) && !label.includes("/"))
      return [
        label.slice(0, 2),
        [
          /Avant/.test(label)
            ? "station-wagon"
            : /^A5/.test(label) && !/Sportback/.test(label)
              ? "sporty"
              : "sedan",
        ],
      ];
    if (/^TT(?:S|RS)?\b/.test(label)) return ["TT", ["sporty"]];
  }
  if (maker === "メルセデス・ベンツ") {
    const b = label.replace(/^メルセデス *AMG */, "");
    const family = b.match(/^(CLA|CLS|SLK|SL|GL[ABCE]|[RACES])\s*\d{2,3}/)?.[1];
    if (family && !label.includes("/")) {
      const type = family.startsWith("GL")
        ? "suv"
        : family === "R"
          ? "minivan"
          : /ワゴン|シューティング|\b(SB|SW)\b/.test(b)
            ? "station-wagon"
            : /^SL/.test(b) || /クーペ|カブリオレ/.test(b)
              ? "sporty"
              : family === "A" && !/セダン/.test(b)
                ? "compact"
                : "sedan";
      return [family + (family.length === 1 ? "クラス" : ""), [type]];
    }
  }
  if (maker === "フォルクスワーゲン") {
    const vw = label.replace(/^New /, "");
    if (/^Golf .*Variant/.test(vw))
      return ["ゴルフヴァリアント", ["station-wagon"]];
    if (/^Golf (eTSI|TSI|GTI|R\b|[12]\.)/.test(vw))
      return ["ゴルフ", ["compact"]];
    for (const [prefix, n, t] of [
      ["Touareg", "トゥアレグ", "suv"],
      ["T-Roc", "T-Roc", "suv"],
      ["T-Cross", "T-Cross", "suv"],
      ["Sharan", "シャラン", "minivan"],
      ["Arteon", "アルテオン", "sedan"],
      ["up!", "up!", "compact"],
      ["The Beetle", "ザ・ビートル", "compact"],
      ["Scirocco", "シロッコ", "sporty"],
    ])
      if (vw.startsWith(prefix + " ")) return [n, [t]];
  }
  if (maker === "ボルボ" && norm(label) === "ボルボV40")
    return ["V40", ["compact"]];
  const extra = extraModels.get(norm(maker + label));
  if (extra) return extra;
  if (maker === "MINI" && /^MINI /i.test(label)) {
    const n = label.replaceAll("-", "ー");
    if (/クラブマン|Clubman/i.test(n)) return ["クラブマン", ["station-wagon"]];
    if (/クロスオーバー|カントリーマン/.test(n))
      return [
        n.includes("カントリー") ? "カントリーマン" : "クロスオーバー",
        ["suv"],
      ];
    if (/コンバーチブル/.test(n)) return ["コンバーチブル", ["sporty"]];
    if (/^MINI (Cooper|ONE|JCW|クーパー|ワン)( |$)/i.test(n))
      return ["MINI", ["compact"]];
  }
  if (maker === "ジャガー" && /^(XE|XF|XJ)\b/.test(label))
    return [
      label.slice(0, 2),
      [/sport *brake/i.test(label) ? "station-wagon" : "sedan"],
    ];
  if (maker === "スマート" && /^フォー(ツー|フォー)/.test(label))
    return [
      label.startsWith("フォーツー") ? "フォーツー" : "フォーフォー",
      ["compact"],
    ];
  if (maker === "BMW" && /^(BMW )?[1357]\d\d(L?[id])?$/.test(label)) {
    const series = label.replace(/^BMW /, "")[0];
    return [series + "シリーズ", [series === "1" ? "compact" : "sedan"]];
  }
  if (
    maker === "メルセデス・ベンツ" &&
    /^[ABCEＳS]\d{3}/.test(label) &&
    !/[\/]|ロング/.test(label)
  )
    return [
      label[0] + "クラス",
      [
        /SW|ワゴン/.test(label)
          ? "station-wagon"
          : /クーペ|カブリオレ/.test(label)
            ? "sporty"
            : /^[AB]/.test(label) && !label.includes("セダン")
              ? "compact"
              : "sedan",
      ],
    ];
  if (maker === "アウディ") {
    if (/^A1\b/.test(label)) return ["A1", ["compact"]];
    if (/^A3 (Sedan|Sportback)\b/.test(label) && !/\//.test(label))
      return ["A3", [label.includes("Sedan") ? "sedan" : "compact"]];
    if (/^A[46] (Avant )?\d/.test(label) && !label.includes("/"))
      return [
        label.slice(0, 2),
        [label.includes("Avant") ? "station-wagon" : "sedan"],
      ];
  }
  if (maker === "フォルクスワーゲン") {
    if (/^Golf (R )?Variant\b/.test(label))
      return ["ゴルフヴァリアント", ["station-wagon"]];
    if (/^Golf Touran\b/.test(label)) return ["ゴルフトゥーラン", ["minivan"]];
    if (/^Golf TSI\b/.test(label)) return ["ゴルフ", ["compact"]];
    if (/^Passat\b/.test(label))
      return ["パサート", [/Variant/.test(label) ? "station-wagon" : "sedan"]];
  }
  if (maker === "ポルシェ") {
    if (/^カイエン/.test(label)) return ["カイエン", ["suv"]];
    if (/^(パナメーラ|Panamera)/.test(label)) return ["パナメーラ", ["sedan"]];
  }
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

// Series rules apply to complete chassis codes only. Periods describe the series,
// not a model year or the availability of a specific drivetrain.
const series = [];
function register(maker, model, slug, slide, rules) {
  for (const [generation, pattern, period] of rules) {
    const url = slug.startsWith("https:")
      ? slug
      : maker === "トヨタ"
        ? "https://manual.toyota.jp/" + slug + "/"
        : "https://www.honda.co.jp/auto-archive/" + slug + "/";
    series.push({
      maker,
      model,
      re: new RegExp("^(?:" + pattern + ")$"),
      data: {
        generation,
        slide,
        doorSource: {
          url,
          title:
            model +
            " " +
            generation +
            (url.includes("carsensor.net") ? " カタログ" : " メーカー資料"),
        },
        ...(period
          ? maker === "ホンダ"
            ? { salesPeriod: period }
            : { productionPeriod: period }
          : {}),
      },
    });
  }
}
const toyota = (...args) => register("トヨタ", ...args);
const honda = (...args) => register("ホンダ", ...args);
for (const [name, slug] of [
  ["アルファード", "alphard"],
  ["ヴェルファイア", "vellfire"],
])
  toyota(name, slug, true, [
    ["20系", "(?:ANH|GGH)2[05]W|ATH20W"],
    ["30系", "(?:AGH|GGH)3[05]W|AYH30W", "2015.01〜2023.05"],
    [
      "40系",
      "AAH[HP]4[05]W|" + (slug === "alphard" ? "AGH" : "TAHA") + "4[05]W",
      "2023.06〜",
    ],
  ]);
for (const [name, slug] of [
  ["ノア", "noah"],
  ["ヴォクシー", "voxy"],
])
  toyota(name, slug, true, [
    ["80系", "Z[RW]R8[05][GW]", "2014.01〜2021.12"],
    ["90系", "(?:MZRA|ZWR)9[0257]W", "2022.01〜"],
  ]);
toyota("エスクァイア", "esquire", true, [
  ["80系", "Z[RW]R8[05]G", "2014.10〜2021.12"],
]);
toyota("シエンタ", "sienta", true, [
  ["170系", "NSP17[02]G|NCP175G", "2015.07〜2022.07"],
  ["10系", "MXP[CL]1[025]G", "2022.08〜"],
]);
toyota("エスティマ", "estima", true, [["50系", "[AG][CS]R5[05]W"]]);
toyota("ルーミー", "roomy", true, [["M900系", "M9[01]0A", "2016.11〜"]]);
toyota("タンク", "tank", true, [["M900系", "M9[01]0A", "2016.11〜2020.09"]]);
for (const [name, slug] of [
  ["ポルテ", "porte"],
  ["スペイド", "spade"],
])
  toyota(name, slug, true, [
    ["140系", "NCP14[15]|NSP14[01]", "2012.07〜2020.12"],
  ]);
toyota("ハイエースバン", "hiacevan", true, [["200系", "GDH20[16]V"]]);
toyota("アイシス", "isis", true, [["10系", "(?:ZGM|ANM|ZNM)1[015][GW]"]]);
toyota("クラウン", "crown", false, [
  ["210系", "(?:ARS|AWS|GRS|GWS)21[0145]", "2012.12〜2018.05"],
  ["220系", "ARS220|AZSH2[01]|GWS224", "2018.06〜2022.06"],
]);
toyota("プリウス", "prius", false, [
  ["30系", "ZVW30", "2009.05〜2015.11"],
  ["50系", "ZVW5[0125]", "2015.12〜2022.12"],
  ["60系", "ZVW6[05]|MXWH6[015]", "2023.01〜"],
]);
toyota("アクア", "aqua", false, [
  ["10系", "NHP10H?", "2011.12〜2021.06"],
  ["MXPK系", "MXPK1[0-6]", "2021.07〜"],
]);
toyota("ハリアー", "harrier", false, [
  ["60系", "(?:ASU|AVU|ZSU)6[05]W", "2013.11〜2020.05"],
  ["80系", "(?:AXUH|AXUP|MXUA)8[05]", "2020.06〜"],
]);
toyota("RAV4", "rav4", false, [
  ["50系", "(?:AXAH|AXAP|MXAA)5[24]"],
  ["60系", "AXA[NP]64"],
]);
for (const [name, slug, gen, re] of [
  ["ヴィッツ", "vitz", "130系", "(?:NSP|KSP|NCP|NHP)13[015]"],
  ["パッソ", "passo", "700系", "M7[01]0A"],
  ["カムリ", "camry", "70系", "AXVH7[05]"],
  ["マークX", "markx", "130系", "GRX13[035]"],
  ["ウィッシュ", "wish", "20系", "ZGE2[0125][GW]"],
  ["C-HR", "c-hr", "X10/50系", "NGX[15]0|ZYX1[01]"],
  ["ライズ", "raize", "A200系", "A2[01][012]A"],
  ["ピクシストラック", "pixistruck", "500系", "S5[01]0U"],
  ["プロボックス", "probox", "160系", "N[CH]P16[05]V"],
  ["プリウスα", "priusalpha", "40系", "ZVW4[01]W"],
  ["ヤリス", "yaris", "XP210系", "KSP210|MXP[AH]1[0457]"],
  ["ヤリスクロス", "yariscross", "XP210系", "MXP[BJ]1[05]"],
  ["カローラ", "corolla", "210系", "(?:NRE|ZRE|ZWE)21[012459]|MZEA17"],
  [
    "カローラツーリング",
    "corollatouring",
    "210系",
    "(?:NRE|ZRE|ZWE)21[012459]W|MZEA1[27]W",
  ],
  [
    "カローラスポーツ",
    "corollasport",
    "210系",
    "(?:NRE|ZWE)21[01349]H|MZEA12H",
  ],
  ["カローラクロス", "corollacross", "10系", "(?:ZSG|MXGA|MXGH|ZVG)1[01356]"],
  ["クラウンクロスオーバー", "crown", "35系", "(?:AZ|TZ)SH35"],
  ["クラウンスポーツ", "crown", "36系", "AZSH36W"],
  ["クラウンエステート", "crown", "38系", "AZSH38W"],
  ["クラウン", "crown", "32系", "AZSH32"],
  ["ランドクルーザー", "landcruiser300", "300系", "[VF]JA300W"],
  ["86", "86", "ZN6", "ZN6"],
])
  toyota(name, slug, false, [[gen, re]]);
toyota("ハイエースワゴン", "hiacewagon", true, [["200系", "TRH2[12][49]W"]]);
honda("N-ONE", "n-one", false, [
  ["JG1/2", "JG[12]", "2012.11〜2020.03"],
  ["JG3/4", "JG[34]", "2020.11〜"],
]);
honda("N-WGN", "n-wgn", false, [
  ["JH1/2", "JH[12]", "2013.11〜2019.06"],
  ["JH3/4", "JH[34]", "2019.07〜"],
]);
honda("ヴェゼル", "vezel", false, [
  ["RU系", "RU[1-4]", "2013.12〜2021.03"],
  ["RV系", "RV[3-6]", "2021.04〜"],
]);
honda("フィット", "fit", false, [
  ["GE/GP系", "GE[6789]|GP[14]", "2007.10〜2013.08"],
  ["GK/GP系", "GK[3456]|GP[56]", "2013.09〜2020.01"],
  ["GR系", "GR[1-8]|GS[4-7]", "2020.02〜"],
]);
honda("オデッセイ", "odyssey", true, [
  ["RC系", "RC[124]", "2013.10〜2022.09"],
  ["RC系", "RC5", "2023.12〜"],
]);
honda("N-BOX", "nbox", true, [
  ["JF1/2", "JF[12]", "2011.11〜2017.08"],
  ["JF3/4", "JF[34]", "2017.09〜2023.09"],
  ["JF5/6", "JF[56]", "2023.10〜"],
]);
honda("フリード", "freed", true, [
  ["GB3/4・GP3", "GB[34]|GP3", "2008.05〜2016.08"],
  ["GB5〜8", "GB[5678]", "2016.09〜2024.05"],
  ["GT系", "GT[1-8]", "2024.06〜"],
]);
honda("ステップワゴン", "stepwgn", true, [
  ["RK系", "RK[1-7]"],
  ["RP1〜5", "RP[1-5]"],
  ["RP6〜8", "RP[678]"],
]);
honda("N-VAN", "n-van", true, [["JJ系", "JJ[12]", "2018.07〜"]]);
honda(
  "N-VAN e:",
  "https://www.honda.co.jp/N-VAN-e/common/pdf/nvan-e_equipment_list.pdf",
  true,
  [["JJ3", "JJ3"]],
);
register(
  "日産",
  "セレナ",
  "https://www3.nissan.co.jp/vehicles/new/serena/specifications.html",
  true,
  [["C28系", "[SFGN]*C28"]],
);
// Exceptions with mixed doors in a single chassis family stay unknown.
honda("オデッセイ", "odyssey", false, [
  ["RB3/4", "RB[34]", "2008.10〜2013.09"],
]);
for (const [name, slug, rules] of [
  [
    "CR-V",
    "cr-v",
    [
      ["RE系", "RE[34]", "2006.10〜2011.10"],
      ["RM系", "RM[14]", "2011.11〜2016.08"],
      ["RW/RT系", "R[WT][1256]", "2018.08〜2022.12"],
    ],
  ],
  ["アコード", "accord", [["CU系", "CU[12]", "2008.12〜2013.03"]]],
  ["グレイス", "grace", [["GM系", "GM[4569]", "2014.12〜2020.07"]]],
  [
    "インサイト",
    "insight",
    [
      ["ZE2", "ZE2", "2009.02〜2014.03"],
      ["ZE4", "ZE4", "2018.12〜2022.12"],
    ],
  ],
  ["ジェイド", "jade", [["FR系", "FR[45]", "2015.02〜2020.07"]]],
  ["シャトル", "shuttle", [["GK/GP系", "GK[89]|GP[78]", "2015.05〜2022.11"]]],
  ["Honda e", "honda-e", [["ZC7", "ZC7", "2020.08〜2024.07"]]],
  ["ストリーム", "stream", [["RN6〜9", "RN[6-9]", "2006.07〜2014.05"]]],
  ["エディックス", "edix", [["BE系", "BE[1-4]", "2004.07〜2009.08"]]],
  ["エアウェイブ", "airwave", [["GJ系", "GJ[12]", "2005.04〜2010.08"]]],
  ["クロスロード", "crossroad", [["RT系", "RT[1-4]", "2007.02〜2010.08"]]],
  ["CR-Z", "cr-z", [["ZF系", "ZF[12]", "2010.02〜2017.01"]]],
  ["S660", "s660", [["JW5", "JW5", "2015.03〜2022.03"]]],
  ["ゼスト", "zest", [["JE系", "JE[12]", "2006.03〜2012.11"]]],
])
  honda(name, slug, false, rules);
const catalogURL = (path) =>
  "https://www.carsensor.net/catalog/" + path + "/list.html";
for (const [maker, model, slug, variants] of [
  [
    "ダイハツ",
    "ムーヴ",
    "daihatsu/move",
    [
      ["LA850系", "LA8[56]0S", true, "F007M002"],
      ["L175系", "L175S", false, "F004M004"],
      ["LA100系", "LA1[01]0S", false, "F005M004"],
      ["LA150系", "LA1[56]0S", false, "F006M007"],
    ],
  ],
  [
    "スバル",
    "ステラ",
    "subaru/stella",
    [
      ["LA850系", "LA8[56]0F", true, "F004M002"],
      ["LA100系", "LA1[01]0F", false, "F002M004"],
      ["LA150系", "LA1[56]0F", false, "F003M008"],
    ],
  ],
  [
    "スズキ",
    "ソリオ",
    "suzuki/sorio",
    [
      ["MA34系", "MA34S", false, "F001M001"],
      ["MA15系", "MA15S", true, "F002M001"],
      ["MA26系", "MA[234]6S", true, "F003M001"],
      ["MA27系", "MA[234]7S|MAD7S", true, "F004M004"],
    ],
  ],
])
  for (const [generation, re, slide, ref] of variants)
    register(maker, model, catalogURL(slug + "/" + ref), slide, [
      [generation, re],
    ]);
function doors(maker, model, code, body) {
  const chassis = code.split("-").at(-1);
  if (
    (maker === "三菱" && model === "eKワゴン" && chassis === "H82W") ||
    (maker === "日産" && model === "オッティ")
  )
    return { slide: null };
  // A representative list is a model-level classification, not a grade guarantee.
  const common = modelDoors[maker]?.[model];
  const specific = series.find(
    (r) => r.maker === maker && r.model === model && r.re.test(chassis),
  )?.data;
  if (specific) return specific;
  if (common)
    return {
      slide: common[0],
      doorScope: "model",
      doorSource: {
        title: model + " 代表カタログ・スライドドア欄",
        url: catalogURL(common[1]),
      },
    };
  return { slide: body.includes("slide-door") ? true : null };
}
// Only split known joint MLIT labels. Keep the source tuple intact.
function namesOf(maker, name, code) {
  if (maker !== "トヨタ") return [name];
  const clean = name.replace(/[ */]+/g, " ").trim();
  if (
    /^(ポルテ スペイド|ルーミー タンク|エスクァイア ノア|ノア ヴォクシー( エスクァイア)?|ヴォクシー ノア|アルファード ヴェルファイア)$/.test(
      clean,
    )
  ) {
    const models = clean
      .split(" ")
      .filter((m) => doors(maker, m, code, []).slide === true);
    if (models.length === clean.split(" ").length) return models;
  }
  return [name];
}
export const cars = [];
export const missing = new Set();
for (const [maker, raw, code, seats, drive, kei, power, refs] of db.specs)
  for (const name of namesOf(maker, raw, code)) {
    const family = classify(maker, name, code, kei);
    if (!family || (kei && seats > 4)) {
      missing.add(maker + " " + name);
      continue;
    }
    const [model, body, key, aliases = []] = family;
    const other =
      code === "DAA-AWS211" && model === "クラウン"
        ? [...aliases, "クラウンアスリート"]
        : model === "ハリアー" && power === "PHEV"
          ? [...aliases, "ハリアーPHEV"]
          : key === "honda:n-box"
            ? [...aliases, "N-BOXジョイ"]
            : key === "honda:n-van"
              ? [...aliases, "N-VAN＋スタイル"]
              : aliases;
    const tags = body.map((t) => (kei ? "軽自動車 " : "普通車 ") + types[t]);
    if (!kei && ["EV", "HV系", "PHEV"].includes(power))
      tags.push("普通車 EV・HV");
    const [index, sheet, row, variant] = refs.at(-1);
    const { year, url, imported } = db.sources[index];
    const title = row
      ? `国土交通省 自動車燃費一覧（${year}年公表）加工・${sheet} ${row}${sheet === "PDFページ" ? "" : "行"}`
      : sheet === "カタログ"
        ? maker + " " + name + " カーセンサー諸元"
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
      ...(!row && /^(?:3BD-(?:S5[01]0[PUJ]|D[AGR]16T))$/.test(code)
        ? { slide: false }
        : doors(maker, model, code, body)),
    });
  }

// The original snapshot stays available for coverage audits. Both live and
// trial ranking use the same evidence rules. A match must include every field
// below; a new year, drive or seat combination does not inherit approval.
const confirmedSpecs = new Map();
function confirm(maker, model, power, seats, tuples, url, extra) {
  for (const tuple of tuples.split(" "))
    confirmedSpecs.set([maker, model, power, seats, tuple].join("|"), {
      url,
      title: maker + " " + model + " 公式諸元",
      ...(extra ? { support: extra } : {}),
    });
}
confirm(
  "スバル",
  "ソルテラ",
  "EV",
  5,
  "ZAA-XEAM11X:F ZAA-XEAM15X:A",
  "https://www.subaru.jp/solterra/specification/docs/specifications.pdf",
);
confirm(
  "トヨタ",
  "サクシード",
  "ガソリン",
  5,
  "DBA-NCP58G:F DBA-NCP59G:A",
  "https://toyota.jp/ucar/catalog/brand-TOYOTA/car-SUCCEED_WAGON/",
);
confirm(
  "トヨタ",
  "タウンエース",
  "ガソリン",
  5,
  "5BF-S403M:R 5BF-S413M:A",
  "https://toyota.jp/pages/contents/townacevan/004_b_010/4.0/pdf/spec/townacevan_spec_202506.pdf",
);
confirm(
  "トヨタ",
  "ハイラックス",
  "ディーゼル",
  5,
  "3DF-GUN226:A",
  "https://toyota.jp/pages/contents/hilux/003_p_001/pdf/hilux_spec_202606.pdf",
);
confirm(
  "マツダ",
  "スクラムワゴン",
  "ガソリン",
  4,
  "3BA-DG18W:A 3BA-DG18W:R",
  "https://www.mazda.co.jp/content/dam/mazda/official/mazda-co-jp/cars/scrum-wagon/common/pdf/scrum-wagon_specification_202605.pdf",
);
confirm(
  "三菱",
  "eKクロスEV",
  "EV",
  4,
  "ZAA-B5AW:F",
  "https://www.mitsubishi-motors.co.jp/lineup/ek_x_ev/spec/pdf/ek_x_ev_spec.pdf",
  "https://www.mitsubishi-motors.co.jp/afterservice/manual/pdf/ek_x_ev_manual.pdf",
);
confirm(
  "三菱",
  "ミニキャブトラック",
  "ガソリン",
  2,
  "3BD-DS16T:A",
  "https://www.mitsubishi-motors.co.jp/lineup/minicab_truck/spec/pdf/minicab_truck_spec.pdf",
);
confirm(
  "三菱",
  "ミニキャブバン",
  "ガソリン",
  4,
  "3BD-DS18V:A",
  "https://www.mitsubishi-motors.co.jp/lineup/minicab_van/spec/pdf/minicab_van_spec.pdf",
);
confirm(
  "日産",
  "キックス",
  "HV系",
  5,
  "6AA-P16:F 6AA-SNP16:A",
  "https://www-asia.nissan-cdn.net/content/dam/Nissan/jp/vehicles/kicks/2606/pdf/kicks_2606_specsheet_01_v2.pdf",
);

// Door type only, never a promise of powered doors or a particular grade.
// Limit even model-wide rules to the observed chassis families.
const sliding = new Map([
  [
    "ダイハツ|タント",
    [
      [
        "LA650S,LA660S",
        "https://www.daihatsu.co.jp/lineup/tanto/05_comfortable.htm",
      ],
      ["LA600S,LA610S", "https://www.daihatsu.com/jp/news/2013/20131003-1.pdf"],
    ],
  ],
  [
    "ダイハツ|ムーヴキャンバス",
    [
      [
        "LA800S,LA810S",
        "https://www.daihatsu.com/jp/news/2016/20160907-1.html",
      ],
      ["LA850S,LA860S", "https://www.daihatsu.co.jp/lineup/move_canbus/"],
    ],
  ],
  [
    "ダイハツ|ウェイク",
    [["LA700S,LA710S", "https://www.daihatsu.com/jp/news/2014/20141110-1.pdf"]],
  ],
  [
    "ダイハツ|ハイゼットカーゴ",
    [
      [
        "S700V,S710V",
        "https://www.daihatsu.co.jp/lineup/cargo/pdf/equipment_chart.pdf",
      ],
    ],
  ],
  [
    "ダイハツ|トール",
    [
      [
        "M900S,M910S",
        "https://www.daihatsu.co.jp/lineup/thor/05_comfortable.htm",
      ],
    ],
  ],
  [
    "スズキ|スペーシア",
    [["MK54S,MK94S", "https://www.suzuki.co.jp/car/spacia/interior/"]],
  ],
  [
    "スズキ|ワゴンRスマイル",
    [["MX81S,MX91S", "https://www.suzuki.co.jp/car/wagonr_smile/"]],
  ],
  [
    "スズキ|エブリイワゴン",
    [["DA17W", "https://www.suzuki.co.jp/car/everywagon/interior/"]],
  ],
  [
    "スバル|シフォン",
    [["LA650F,LA660F", "https://www.subaru.jp/chiffon/chiffon/utility/"]],
  ],
  [
    "日産|ルークス",
    [
      [
        "BB1A,BB2A,BB5A,BB6A",
        "https://www-asia.nissan-cdn.net/content/dam/Nissan/jp/vehicles/roox/2611/pdf/roox_2611_specsheet_01.pdf",
      ],
    ],
  ],
  [
    "三菱|デリカミニ",
    [
      [
        "BA1A,BA2A,BA5A,BA6A",
        "https://www.mitsubishi-motors.co.jp/lineup/delica_mini/",
      ],
    ],
  ],
  [
    "三菱|eKスペース",
    [
      [
        "BA1A,BA5A",
        "https://www.mitsubishi-motors.co.jp/lineup/ek_space/spec/spe_01.html",
      ],
    ],
  ],
  [
    "三菱|デリカD:5",
    [
      [
        "CV1W",
        "https://www.mitsubishi-motors.co.jp/lineup/delica_d5/spec/spe_01.html",
      ],
    ],
  ],
  [
    "三菱|デリカD:2",
    [
      [
        "MBD7S,MB37S",
        "https://www.mitsubishi-motors.co.jp/lineup/delica_d2/spec/spe_01.html",
      ],
    ],
  ],
  [
    "三菱|ミニキャブバン",
    [
      [
        "DS18V",
        "https://www.mitsubishi-motors.co.jp/lineup/minicab_van/spec/spe_01.html",
      ],
    ],
  ],
  ["トヨタ|タウンエース", [["S403M,S413M", "https://toyota.jp/townacevan/"]]],
  [
    "マツダ|フレアワゴン",
    [
      [
        "MM54S,MM94S",
        "https://www.mazda.co.jp/content/dam/mazda/official/mazda-co-jp/cars/flair-wagon/common/pdf/flair-wagon_catalog.pdf",
      ],
    ],
  ],
  [
    "マツダ|スクラムバン",
    [
      [
        "DG18V",
        "https://www.mazda.co.jp/content/dam/mazda/official/mazda-co-jp/cars/commercial/scrum-van/pdf/scrum-van_catalog.pdf",
      ],
    ],
  ],
  [
    "マツダ|スクラムワゴン",
    [
      [
        "DG18W",
        "https://www.mazda.co.jp/content/dam/mazda/official/mazda-co-jp/cars/scrum-wagon/common/pdf/scrum-wagon_specification_202605.pdf",
      ],
    ],
  ],
]);
const approvedHosts = new Set([
  "www.mlit.go.jp",
  "www.suzuki.co.jp",
  "www.subaru.jp",
  "www.daihatsu.co.jp",
  "toyota.jp",
  "www.honda.co.jp",
  "www.mazda.co.jp",
  "lexus.jp",
  "www-asia.nissan-cdn.net",
]);
export const diagnosisRows = cars.flatMap((c) => {
  const source =
    confirmedSpecs.get(
      [c.maker, c.model, c.power, c.seats, c.code + ":" + c.drive].join("|"),
    ) ?? (approvedHosts.has(new URL(c.source.url).hostname) ? c.source : null);
  if (!source) return [];
  const row = { ...c, source };
  if (
    c.generation &&
    c.doorSource &&
    ["manual.toyota.jp", "www.honda.co.jp", "www3.nissan.co.jp"].includes(
      new URL(c.doorSource.url).hostname,
    )
  )
    return [row];
  const {
    doorScope,
    doorSource,
    generation,
    productionPeriod,
    salesPeriod,
    ...base
  } = row;
  const ref = sliding
    .get(c.maker + "|" + c.model)
    ?.find(([codes]) => codes.split(",").includes(c.code.split("-").at(-1)));
  if (ref)
    return [
      {
        ...base,
        slide: true,
        doorScope: "chassis",
        doorSource: {
          url: ref[1],
          title: c.maker + " " + c.model + " 公式ドア資料",
        },
      },
    ];
  if (
    (c.model === "エブリイ" &&
      c.code === "5BD-DA18V" &&
      source.url.startsWith("https://www.suzuki.co.jp/")) ||
    (c.model === "クリッパーバン" &&
      c.code === "5BD-DR18V" &&
      source.url.startsWith("https://www-asia.nissan-cdn.net/"))
  )
    return [{ ...base, slide: true }];
  return [
    {
      ...base,
      slide: null,
      tags: c.tags.map((t) => (t === "軽自動車 スライドドア" ? "軽自動車" : t)),
    },
  ];
});

// Review queue only. A series or grade hint alone never creates a recommendation.
export function reviewKind(label) {
  const [make, ...rest] = label.split(" "),
    n = rest.join(" ");
  if (
    /[/、,]|プレミオ|クラウンコンフォート|アルファード ヴェルファイア/.test(n)
  )
    return "複数名・併記";
  if (
    /^(TMUK|ホンダオブ|クライスラー ジープ|BMW (?:mini|clubman|ペースマン|クロスオーバー|クーパー))/i.test(
      label,
    )
  )
    return "ブランド・輸入元差";
  if (
    /^(DEFENDER|レンジローバー|ラングラー|ディアス|New Golf|Golf |ボルボ ?V[469]0|XK |F-TYPE|レガシィ|スクラム)/i.test(
      n,
    )
  )
    return "既存系列・別表記候補";
  if (
    (make === "BMW" &&
      /^(BMW )?(M?[1345678]\d\d|ActiveHybrid|X[1-7])/.test(n)) ||
    /^(A[346] |Mercedes-AMG A|メルセデス.*GLS|GL63|XFR)/.test(n)
  )
    return "既存系列のグレード・派生候補";
  if (
    /^(RS|SQ|S[1-8]|CL|GLK|ML|V ?\d|G ?\d|SLC|718|Cayman|Boxster|ボクスター|ケイマン|BMW M[2-8]\b|メルセデス.*(?:GT|SLC|CLE|G63)|ボルボ[CX]|DS[45]|207|308|408|SX4|AZ-|Abarth|ジュニア|Volkswagen CC)/.test(
      n,
    )
  )
    return "独立車種・未収録候補";
  return "要追加確認";
}
export function coverage(inventory) {
  const known = new Set(cars.map((c) => c.key));
  // https://www.carsensor.net/catalog/toyota/crown_athlete/F004/M005G004/
  // Athlete is a Crown trim (DAA-AWS211), not a second recommendation.
  const athlete = aliases.get(norm("トヨタクラウンアスリート"));
  if (athlete && cars.some((c) => c.other.includes(athlete.modelName)))
    known.add(athlete.key);
  const inventoryLabels = inventory.map((v) => v.makerName + " " + v.carName);
  const names = new Set(
    cars.flatMap((c) =>
      [c.name, c.model, ...c.other].map((n) => norm(c.maker + n)),
    ),
  );
  const unmatched = inventoryLabels.filter((n) => !names.has(norm(n)));
  return {
    years: [...new Set(db.sources.map((x) => x.year).filter(Boolean))].sort(),
    groups: db.specs.length,
    conflicts: db.conflicts.length,
    unparsed: db.sources.filter((x) => !x.groups).map((x) => x.url),
    makers: new Set(cars.map((c) => c.maker)).size,
    models: new Set(cars.map((c) => c.maker + c.model)).size,
    generations: new Set(
      cars
        .filter((c) => c.generation)
        .map((c) => [c.maker, c.model, c.generation].join("|")),
    ).size,
    groupedOptions: match({ requiredSeats: 1 }).candidates.reduce(
      (n, c) => n + c.options.length,
      0,
    ),
    eligibleRows: cars.length,
    unknownDoors: [
      ...new Set(
        cars
          .filter((c) => c.slide === null)
          .map((c) => c.maker + " " + c.model),
      ),
    ],
    missingDictionary: dictionary
      .filter((x) => !known.has(x.key))
      .map((x) => x.key),
    missingInventory: [...new Set(unmatched)],
    inventoryTotal: inventory.length,
    inventoryMatched: inventory.length - unmatched.length,
    uniqueSpecs: new Set(
      cars.map((c) =>
        [c.maker, c.model, c.code, c.seats, c.drive, c.power].join("|"),
      ),
    ).size,
    generationRows: cars.filter((c) => c.generation).length,
    slideByModelReference: cars.filter((c) => c.doorScope === "model").length,
    slideWithSeriesSource: cars.filter((c) => c.doorSource && !c.doorScope)
      .length,
    unresolved: [...missing],
    reviewCounts: [...missing].reduce((counts, n) => {
      const k = reviewKind(n);
      counts[k] = (counts[k] || 0) + 1;
      return counts;
    }, {}),
    unavailable: {
      grade: "未確認",
      salesPeriodUnknown: cars.filter((c) => !c.salesPeriod).length,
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
// Japanese brands, not the factory country. Imported Japanese-brand cars are
// still domestic-brand candidates; the existing explicit import exclusion stays strict.
const domesticMakers = new Set(["トヨタ","レクサス","日産","ホンダ","マツダ","スバル","スズキ","ダイハツ","三菱","光岡自動車","いすゞ","日野","三菱ふそう","UDトラックス"]);
export const isDomesticMaker = (maker) => domesticMakers.has(makerOf(maker));
function wantsForeign(input, groups) {
  const preferred = strings(input.desired?.manufacturers);
  const generic = /輸入車|外車|欧州車|ドイツ車|アメ車/;
  const foreign = new Set(groups.filter(c => !isDomesticMaker(c.maker)).map(c => c.maker));
  if (preferred.some(v => generic.test(v) || foreign.has(makerOf(v)))) return true;
  const text = String(input.otherRequest ?? "").normalize("NFKC");
  // A used car being replaced, or a car explicitly disliked, isn't a request.
  for (const part of text.split(/[。！？、,\n]/)) {
    if (/避け|不要|嫌|苦手|除外|以外|国産(?:車)?(?:のみ|限定|希望)|売却|手放|乗り換え元|乗換前|現在|今の|保有|残す|下取|から乗り換/.test(part)) continue;
    if (generic.test(part) && !/ではな|じゃな|なくても|こだわらな/.test(part)) return true;
    const name = norm(part);
    if (MAKER_DICTIONARY.some(m => foreign.has(m.makerName) && m.aliases.some(a => {
      const alias = norm(a);
      return alias.length >= (/^[A-Z0-9]+$/.test(alias) ? 3 : 2) && name.includes(alias);
    }))) return true;
    // Model-only requests are recognized when the wording actually asks for it.
    if (groups.some(c => !isDomesticMaker(c.maker) && norm(c.model).length >= 2 &&
      new RegExp(norm(c.model).replace(/[.*+?^\$\{\}()|[\]\\]/g,"\\$&") +
        "(?:が|を|も|で|に|の)?(?:希望|欲しい|ほしい|検討|気になる|候補|乗りたい|優先)").test(name))) return true;
  }
  return false;
}

// Only explicit, unambiguous purchase ceilings. Stock is a dated observation,
// never evidence of a model's market price or the availability of a variant.
export function budgetFor(input, stock = inventory.vehicles) {
  const text = String(input.otherRequest ?? "")
    .normalize("NFKC")
    .replace(/\s/g, "");
  if (
    /月々|月額|下取り|維持費|年収|修理|値引|買取|前後|程度|くらい|ぐらい|未満|超え|超過|万[kK][mM]|万キロ|万㎞|万ドル|万ポイント|万[〜~～]|頭金|ローン|以上|最低|〜|～|~|\d,\d/.test(
      text,
    ) ||
    text.split("万").length !== 2
  )
    return null;
  const amount =
    text.match(
      /(?:予算|総額|上限)(?:は|が|で|:)?(\d{1,4}(?:\.\d+)?)万円?(?![a-zA-Z])/u,
    )?.[1] ??
    text.match(/(?<![\d.])(\d{1,4}(?:\.\d+)?)万円?(?:以内|以下|まで)/)?.[1];
  if (!amount || !(Number(amount) > 0)) return null;
  const examples = new Map();
  for (const v of stock) {
    const price = String(v.totalPrice)
      .normalize("NFKC")
      .match(/^([0-9]+(?:\.\d+)?)万円$/);
    const year = String(v.year).match(/^(\d{4})年$/);
    if (!price || !year || !(Number(price[1]) > 0)) continue;
    const key = norm(v.makerName + v.carName);
    if (!examples.has(key)) examples.set(key, []);
    examples.get(key).push([Number(year[1]), Number(price[1])]);
  }
  return { ceiling: Number(amount), examples };
}
function stockHint(c, budget) {
  if (!budget) return null;
  const period = c.salesPeriod || c.productionPeriod;
  // A transition year alone cannot identify a generation.
  const [start, end] = (period || "")
    .split("〜")
    .map((x) => Number(x.slice(0, 4)));
  const observations = [c.model, ...c.other].flatMap(
    (n) => budget.examples.get(norm(c.maker + n)) || [],
  );
  const compatible = observations.filter(
    ([year]) => !period || (year > start && (!end || year < end)),
  );
  if (!compatible.length) return null;
  if (!compatible.some(([, price]) => price <= budget.ceiling))
    return "例は予算超";
  return period ? "期間内の予算例" : "同名の予算例";
}
export function match(input, profile = {}, rows = diagnosisRows, audit) {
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
  // The UI's low-emission group includes HV. Narrow only explicit restrictions.
  const powerRequest = String(input.otherRequest ?? "")
    .normalize("NFKC")
    .toUpperCase()
    .replace(/\s/g, "");
  const requiredPower = powerRequest
    .match(
      /(?:^|[^A-Z])((?:PHEV|EV|HV)(?:(?:・|か|または|又は|もしくは|と|\/|、)(?:PHEV|EV|HV))?)(?:が|は|に|の)?(?:必須|限定|のみ)(?!ではな|じゃな|でなく|以外|としない|ではあり|ならず)/,
    )?.[1]
    ?.match(/PHEV|EV|HV/g)
    ?.map((p) => p === "HV" ? "HV系" : p);
  const mustSlide = /スライドドア(?:が|は)?(?:必須|限定)/.test(
    input.otherRequest,
  );
  const exclude = strings(avoid.manufacturers).map(makerOf).map(norm);
  const excludedModels = strings(avoid.models).map(norm);
  const preferred = strings(wanted.manufacturers).map(makerOf).map(norm);
  if (audit) {
    audit.required = { seatsAtLeast: input.requiredSeats, must4, mustSlide,
      requiredPower: requiredPower ?? [], avoidSlide: banned.includes("スライドドア") };
    audit.rejected = {};
  }
  const reasons = {};
  const grouped = new Map();
  const budget = budgetFor(input);
  const hints = new Map();
  function reject(c) {
    if (!Number.isInteger(c.seats) || !["A", "F", "R"].includes(c.drive))
      return "根拠不足";
    if (c.seats < input.requiredSeats) return "定員不足";
    if (requiredPower && !requiredPower.includes(c.power))
      return "必須動力条件外";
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
      if (audit) {
        const group = audit.rejected[why] ??= {};
        const model = c.maker + " " + c.model;
        group[model] = (group[model] ?? 0) + 1;
      }
      continue;
    }
    const typeKey = c.tags.find((t) => want.includes(t)) || c.tags[0];
    const k = c.maker + c.model;
    const options = grouped.get(k) || [];
    const key = [
      k,
      c.salesPeriod,
      c.productionPeriod,
      c.power,
      c.other.join(","),
    ].join("|");
    if (!hints.has(key)) hints.set(key, stockHint(c, budget));
    options.push({ ...c, typeKey, stockHint: hints.get(key) });
    grouped.set(k, options);
  }
  // All eligible families reach ranking. Choose a real variant within each family.
  const request = norm(input.otherRequest);
  const focus = (
    Array.isArray(profile?.focus) ? profile.focus : [profile?.focus]
  ).slice(0, 4);
  const priority = (c) => [
    request.includes(norm(c.code.split("-")[1])),
    !!c.generation && request.includes(norm(c.generation)),
    request.includes(norm(c.name)),

    ...focus.map((f) =>
      f === "room"
        ? c.seats > input.requiredSeats
        : f === "slide"
          ? c.slide === true
          : f === "awd"
            ? c.drive === "A"
            : f === "electric"
              ? ["EV", "PHEV", "HV系"].includes(c.power)
              : false,
    ),
    c.stockHint === "期間内の予算例",
    c.stockHint === "同名の予算例",
    prefs.includes("スライドドア") && c.slide === true,
    preferred.includes(norm(c.maker)),
    request.includes(norm(c.model)),
    isDomesticMaker(c.maker),
  ];
  function compare(a, b) {
    const x = priority(a),
      y = priority(b);
    const i = x.findIndex((v, j) => v !== y[j]);
    return i < 0 ? 0 : Number(y[i]) - Number(x[i]);
  }
  const allCandidates = Array.from(grouped.values(), (g) => {
    g.sort(compare);
    const variants = new Map();
    for (const car of g) {
      const key = [
        car.generation ?? car.code,
        car.salesPeriod,
        car.tags.join(","),
        car.typeKey,
        car.seats,
        car.drive,
        car.power,
        car.slide,
      ].join("|");
      const prior = variants.get(key);
      // Collapse only equivalent rows. An explicit request always wins.
      if (!prior || (compare(prior, car) === 0 && !vehicleKnowledge(prior).length &&
          vehicleKnowledge(car).length && !request.includes(norm(prior.code.split("-")[1]))))
        variants.set(key, car);
    }
    return { ...g[0], options: [...variants.values()] };
  }).sort(compare);
  // Do not fill a list with foreign brands solely because they are first in
  // the source file. When the customer has not asked for them, show Japanese
  // brands if any meet all requirements. Never relax a hard condition.
  const hasDomestic = allCandidates.some(c => isDomesticMaker(c.maker));
  const foreignRequested = wantsForeign(input, allCandidates);
  const domesticOnly = hasDomestic && !foreignRequested;
  const candidates = domesticOnly
    ? allCandidates.filter(c => isDomesticMaker(c.maker))
    : allCandidates;
  if (domesticOnly) {
    for (const group of grouped.values()) {
      if (isDomesticMaker(group[0].maker)) continue;
      const why = "国産メーカーを優先";
      reasons[why] = (reasons[why] ?? 0) + group.length;
      if (audit) {
        const excluded = audit.rejected[why] ??= {};
        const name = group[0].maker + " " + group[0].model;
        excluded[name] = group.length;
      }
    }
  }
  if (audit) audit.required.originPolicy = domesticOnly ? "domestic-first" : foreignRequested ? "explicit-foreign-interest" : "no-eligible-domestic";
  return { candidates, reasons, budget: budget?.ceiling ?? null };
}

