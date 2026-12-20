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

// Domestic dictionary has priority. Only exact additional names are classified here.
const extraModels = new Map();
for (const [maker, groups] of Object.entries({
  トヨタ: {
    suv: "C-HR bZ4Xツーリング クラウンエステート",
    compact: "bB iQ イスト オーリス カローラルミオン",
    sporty: "GRヤリス GRカローラ コペン",
    sedan: "SAI カローラアクシオ クラウンセダン コンフォート",
    minivan: "アイシス ウィッシュ グランエース パッソセッテ",
    "van-truck": "プロボックス",
    truck: "ピクシストラック",
    standard: "ピクシスエポック",
  },
  ホンダ: {
    sedan: "レジェンド インスパイア アコード",
    minivan: "ジェイド エディックス エリシオン ストリーム",
    suv: "WR-V クロスロード",
    sporty: "CR-Z プレリュード",
    standard: "N-ONE_e:",
    "slide-door": "N-VAN_e: N-BOX＋",
    "station-wagon": "アコードツアラー エアウェイブ",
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
  スバル: { compact: "トレジア", standard: "ルクラ", suv: "レックス" },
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
    standard: "アイ トッポ eKスポーツ",
    "slide-door": "タウンボックス",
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
        doorSource: { url, title: model + " " + generation + " メーカー資料" },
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
  ["50系", "ZVW5[015]", "2015.12〜2022.12"],
  ["60系", "ZVW6[05]|MXWH6[015]", "2023.01〜"],
]);
toyota("アクア", "aqua", false, [
  ["10系", "NHP10H?", "2011.12〜2021.06"],
  ["MXPK系", "MXPK1[0-6]", "2021.07〜"],
]);
toyota("ハリアー", "harrier", false, [
  ["60系", "(?:ASU|AVU|ZSU)6[05]W", "2013.11〜2020.05"],
  ["80系", "(?:AXUH|MXUA)8[05]", "2020.06〜"],
]);
toyota("RAV4", "rav4", false, [
  ["50系", "(?:AXAH|MXAA)5[24]"],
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
  ["GR系", "GR[1-8]", "2020.02〜"],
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
register(
  "スズキ",
  "ソリオ",
  "https://www.suzuki.co.jp/car/solio/detail/pdf/detail.pdf",
  true,
  [["MA27系", "MA27S|MAD7S"]],
);
function doors(maker, model, code, body) {
  const chassis = code.split("-").at(-1);
  return (
    series.find(
      (r) => r.maker === maker && r.model === model && r.re.test(chassis),
    )?.data ?? { slide: body.includes("slide-door") ? true : null }
  );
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
      key === "honda:n-box"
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

export function coverage(inventory) {
  const known = new Set(cars.map((c) => c.key));
  const inventoryLabels = inventory.map((v) => v.makerName + " " + v.carName);
  const names = new Set(
    cars.flatMap((c) =>
      [c.name, c.model, ...c.other].map((n) => norm(c.maker + n)),
    ),
  );
  const unmatched = inventoryLabels.filter((n) => !names.has(norm(n)));
  return {
    years: [...new Set(db.sources.map((x) => x.year))].sort(),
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
    slideWithSeriesSource: cars.filter((c) => c.doorSource).length,
    unresolved: [...missing],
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
    !!c.generation && request.includes(norm(c.generation)),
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
        car.generation ?? car.code,
        car.salesPeriod,
        car.tags.join(","),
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
