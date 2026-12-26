// Only log the fields used by the questionnaire. Never serialize the request,
// LINE identity, raw AI input/output, inventory records or exception strings.
import { diagnosisRows } from "./vehicleMatcher.js";
import { IMPRESSION_OPTIONS } from "../../diagnosisFormMigration.js";

const hidden = "［非表示］";
const vehicles = new Set(diagnosisRows.flatMap(c => [c.maker, c.model]));
const roles = new Set("自分 本人 妻 夫 父 母 子供 子ども 息子 娘 家族 夫婦 家族全員 祖父 祖母".split(" "));
const choices = new Set([
  ...vehicles, ...diagnosisRows.flatMap(c => c.tags), ...IMPRESSION_OPTIONS, "乗り心地・静粛性",
  ..."1〜2人 3〜4人 5人 6〜7人 8人以上 18〜29歳 30〜39歳 40〜49歳 30〜49歳 50〜59歳 60〜69歳 70〜79歳 80歳以上 小学生（年齢未指定） 中学生 高校生".split(" "),
  ...Array.from({ length: 12 }, (_, i) => i + "歳"),
  ..."乗り換え 増車・新規購入 特にこだわらない".split(" "),
  ..."大きすぎる 小さすぎる 運転しにくい 燃費が悪い 故障・不具合 古くなった・外装の劣化 古くなった 安全性能を上げたい 荷物が積みにくい 乗る人数が変わった デザインに飽きた 塗装や外装の劣化 維持費が高い".split(" "),
  ..."高級感 かっこいい スポーティ かわいい アウトドア系 カスタム系 ノーマル系 シンプル シンプル・ノーマル系 低燃費・HV スライドドア 運転しやすい 乗り心地が良い 室内が広い 静粛性が高い 安全性能 4WD 荷室が広い 加速・走り 燃費が良い".split(" "),
  ..."大きい車 小さい車 車高が高い車 車高が低い車 商用車っぽい車 輸入車 ハイブリッド・EV".split(" "),
]);
const choice = x => choices.has(x) ? x : x === "" ? "" : hidden;
const list = (x, fn = choice) => Array.isArray(x) ? x.map(fn) : [];
const flag = x => typeof x === "boolean" ? x : null;
const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
// Closed vocabulary: an unrecognized word is never presumed to be anonymous.
// Also applied to recommendations, which can echo the user's free text.
const words = new Set(`
BOX EV HV L N PHEV R RZ SUV WLTC X e あり ありま ある あれ い いえる え えたい えて おき お母さま か かし
から が き く けたい げ げた こちら こと この ご ごと さ さく し した しない しま しょう すぎる する ず せ せん そちら そのもの た
たい ため だ だけ ち っ って つけ つつ て で でき できる です ですが では でも と という とき ときの として どちら どれ な ない
ながら なく なので なら なり なる に にくい にし ぬかるむ の ので のみ は ば へ べ ま ます まで まり め も もの ものの や やす
やすい やめ よう より ら られる る れ わ わずか わせ を ん アクア アリア アルト アルファ カタログ カム カローラ カー ガソリン キャリイ
キャンプ クス クラウン クロス クロスオーバー コンパクト サン シエンタ スク ステップ ステーション スバル スペーシア スマイル スライド セ セダン
ゼット ソ ソル タント ツーリング テラ ディーゼル デリカ トヨタ トラック ド ドア ノア ノート ハイ バー パッ ビター フィット フォレスター
フリー プリウス ポイント マツダ マーク ミニ ミニバン ミー ムーヴキャンバス モード ヤリ ヤリス ラ リ リオ リーフ ルー レガシィ レナ ロス
ワゴン ヴィッツ ード 一つ 一台 一度 一方 一緒 一致 万 上 上回る 下回る 不満 不要 両 両方 中 中心 乗 乗せる 乗り 乗り換え 乗り換える
乗り降り 乗る 乗れる 乗員 乗車 乗降 予算 二人 人 人数 今 今回 仕事 仕様 付き 代 代わり 代替 以内 以外 任 任せる 低 低い 低め 住宅
余地 余裕 作業 使 使い 使い分け 使い方 使う 使える 使用 例 価格 保 保育園 候補 値 備え 優先 優劣 充電 先 入り 入る 入れ 入れる 全
全体 全幅 全長 兼ね合い 内側 円 出 出かける 出る 出入り 分 分かる 分かれ 分かれ目 分け 分ける 分担 分類 切り替え 切り替える 判断 別 別に
利用 前輪 加 加わる 助け 動力 区分 半径 参考 反映 収 収穫 受け入れる 古く 合 合う 同じ 名 向かう 向き 向け 含 含む 含める 回 回り
回転 国産 地上 地域 基本 基準 場 場合 場所 場面 増え 増やす 変 変える 変わり 変わる 変化 外 外せる 外部 多い 多く 夜間 大 大きい
大きく 大きな 夫婦 好み 子ども 定員 実家 室 室内 室長 家庭 家族 寸法 対応 対象 専用 小 小さい 小回り 小学生 少し 左右 差 希望 席 帰省
幅 平日 幼児 広 広い 広げる 広め 座席 引き継ぎ 強 形 形状 役 役割 往復 後 必要 必須 応え 情報 想定 意識 感じる 感覚 手 手がかり
手伝い 手伝う 手掛かり 抑え 抑える 折り合い 担 担う 担当 持 指定 探 探す 控えめ 提示 故障 数 数値 数字 断定 方 方式 方法 日 日々 時
時に 普段 普通 暮らし 替え 替える 替わり 最 最も 最大 最小 月 望む 未 材料 条件 枠 根拠 案 検討 構成 横 機会 歳 残 残す 残せる 母
毎日 比べ 比べる 比較 気 気持ち 求める 決め 決める 決め手 沿い 沿う 活 活用 測定 満 満たす 点 燃料 燃費 片道 物 狭 狭い 理由 環境 生
用 用意 用途 畑 異 異なる 病院 目安 直し 直接 相性 短い 確保 確認 示す 祖父母 移動 種別 積む 積める 積載 積雪 立 範囲 系 細 組み立て
絞り 給油 続ける 維持 総額 縮 縮小 置 置き場 習い事 考え 考える 考え方 自宅 荷 荷物 行き 街 表示 補 見 見る 見比べる 見直し 見直す
視野 親族 計画 設備 許容 譲る 譲れる 買い替え 買い物 貸す 費 購入 踏 車 車体 車種 軸 軽 軽自動車 輪 農作業 近い 近く 送り迎え 送迎
通う 通勤 通院 連れ 週末 運び 運ぶ 運転 道具 違い 違う 遠出 選 選び 選び方 選ぶ 選べる 選択 選択肢 避 配慮 重 重視 量 長 長距離 開き
間 限 際 隣 離れ 雪 面 額 駆動 駐車 高 高い 高め
問 新しい 貸し 充電器 B4 合わせ 提案 4WD AWD FF FR 2WD JC08 EV HV PHEV SUV N BOX WLTC km L kg mm m V
買い替え 乗換 乗換え 選定 提案 送る 雪道 凍結 山道 狭く 狭さ 輸入 新車 中古 まで 必須 限定 除外 不可 あり ほしい 欲しい 希望 便利 燃費 安全 性 性能 乗り心地 充電 器 片道 毎週 昼 朝 夜 休日 土日 週 年 年間 走行 距離 近所 通学 送り 迎え 子育て 赤ちゃん 子供 こども 幼稚園 中学生 高校生 祖母 祖父 父 妻 夫 両親 介護 介助 ベビーカー チャイルド シート 車椅子 車いす 釣り 趣味 ゴルフ 車中泊 旅行 通勤 通院 病院 家 買物 買い物 旅行 荷室 荷台 荷物 段差 取り回し ハイブリッド プラグイン 電気 自動車 バッテリー 続け 乗せ 通る 長い 車庫 自宅 駐車場 悪い 不便 上限 程度 総額 新規 増車 車検 大き づらい 重い 軽い 感 静か 静粛 快適 デザイン 色 白 黒 相談 条件 避ける メーカー タイプ 車両 故障 必要 通常 名前 例 具体 的 今後 今回 毎 年式 現在 所有 同乗 帰り 使い分ける 車内 立体 住宅街 坂道 天井 積み 降ろし 開閉 後席 給油 なし 可能 まま ために したい ません とても おすすめ なくても でも その ずに ですが この なるべく できれば 少ない 良い よい 悪く もしくは または かつ 両立
`.trim().split(/\s+/));
for (const name of vehicles) {
  if (name && !/^\d+$/.test(name)) words.add(name);
}
const punctuation = /^[\s。、，,！!？?・「」()（）〜～／/：:…+-]$/u;
export function redact(value) {
  if (typeof value !== "string") return value == null ? "" : hidden;
  const cleaned = value.normalize("NFKC").replace(/\p{Cf}/gu, "")
    .replace(/(?:氏名|名前|住所|電話|携帯|連絡先|メール|LINE\s*ID|ユーザーID|パスワード|トークン|認証情報|Bearer|APIキー|暗証番号)\s*[:はが]?[^。\n、]*/gi, "■")
    .replace(/[^\s。、,;]+/gu, token =>
      token.includes("@") || /(?:さん|(?<!仕)様|(?<!お母)さま)(?=です|の|は|が|と|$)/.test(token)
        ? "■" : token)
    .replace(/(?:https?:\/\/|www\.|sk-|@|U[a-f0-9]{32})[^\s。、]*/gi, "■")
    .replace(/(?:\d[\s().ー-]*){7,}/g, "■");
  let out = "";
  for (const { segment, index } of segmenter.segment(cleaned)) {
    const numeric = /^\d{1,4}(?:\.\d{1,2})?(?:km|mm|kg|m|V)$/.test(segment) ||
      (/^\d{1,4}$/.test(segment) &&
       /^(?:人|名|歳|万円|回|系|列|台|分|時間|日間|年式|〜\d人)/.test(cleaned.slice(index + segment.length, index + segment.length + 3)));
    if (words.has(segment) || punctuation.test(segment) || numeric) out += segment;
    else if (!out.endsWith(hidden)) out += hidden;
  }
  return out;
}

function questions(a) {
  const h = a.household ?? {}, d = a.desired ?? {}, v = a.avoid ?? {};
  const car = c => c ? {
    model: choice(c.model), bodyType: choice(c.bodyType ?? ""), mainDriver: c.mainDriver && !roles.has(c.mainDriver) ? hidden : c.mainDriver || "",
  } : null;
  return {
    Q1: { requiredSeats: a.requiredSeats, maximumPassengersLabel: choice(a.maximumPassengersLabel),
      driverAges: list(a.driverAges), passengerAges: list(a.passengerAges) },
    Q2: { hasOwnedCars: flag(h.hasOwnedCars), purchasePlan: choice(h.purchasePlan),
      ownedCars: list(h.ownedCars, car), replacementTarget: car(h.replacementTarget),
      retainedCars: list(h.retainedCars, car), replacementReasons: list(h.replacementReasons),
      replacementReasonMemo: redact(h.replacementReasonMemo) },
    Q3: { manufacturers: list(d.manufacturers), typeKeys: list(d.typeKeys),
      weightedPreferences: list(d.weightedPreferences, p => choice(p?.label)), impressionPriority: choice(d.impressionPriority ?? "") },
    Q4: { none: flag(v.none), manufacturers: list(v.manufacturers), models: list(v.models),
      typeKeys: list(v.typeKeys), conditions: list(v.conditions),
      manufacturerReason: redact(v.manufacturerReason), modelReason: redact(v.modelReason) },
    Q5: { otherRequest: redact(a.otherRequest) },
  };
}

// Bound each line by encoded size; split only after redaction. Normal records
// remain JSON objects. For long records concatenate fragment strings by part.
function emit(meta, section, data) {
  const json = JSON.stringify(data);
  if (Buffer.byteLength(json) < 3000) {
    console.info("DIAGNOSE_DETAIL", JSON.stringify({ ...meta, section, data }));
    return;
  }
  const parts = [];
  let chunk = "", bytes = 0;
  for (const c of json) {
    const n = c === '"' || c === "\\" ? 2 : Buffer.byteLength(c);
    if (bytes + n > 3000) {
      parts.push(chunk);
      chunk = "";
      bytes = 0;
    }
    chunk += c;
    bytes += n;
  }
  parts.push(chunk);
  parts.forEach((fragment, index) => console.info("DIAGNOSE_DETAIL",
    JSON.stringify({ ...meta, section, part: index + 1, parts: parts.length, fragment })));
}

export function logDiagnosis(meter, start, config, audit, response) {
  try {
    const cachedId = response?.checks?.diagnosisId;
    const meta = {
      id: /^[a-f0-9-]{36}$/.test(cachedId) ? cachedId : meter.id,
      requestId: meter.id, at: new Date(start).toISOString(),
    };
    console.info("DIAGNOSE", JSON.stringify({
      ...meter, ...meta, ms: Date.now() - start,
      estimatedUSD: meter.uncertain ? null : meter.nanoUSD / 1e9,
    }));
    if (!audit.answers) return;
    const send = (section, data) => emit(meta, section, data);
    send("questions", questions(audit.answers));
    send("conditions", {
      aiCalled: meter.calls > 0, model: config.model, effort: config.effort,
      answers: "questions", budgetManYen: audit.baseline.budget,
      ...audit.required, candidates: audit.baseline.candidates.length,
      cached: meter.status === "cached",
    });
    if (response?.result) send("recommendations", response.result.recommendations.map(r => ({
      rank: r.rank, maker: r.maker, model: r.model, score: r.score,
      reason: redact(r.reason), futureFit: redact(r.futureFit),
    })));
    if (response?.result?.futureAdvice) send("futureAdvice", redact(response.result.futureAdvice));
    // Same order as ranking input. A rejected variant need not exclude a family.
    send("eligible", audit.baseline.candidates.map(c => c.maker + " " + c.model));
    send("excludedVariants", audit.rejected);
  } catch {
    // Do not log the exception: it can contain input. Never fail a diagnosis.
    try { console.info("DIAGNOSE_LOG_ERROR", meter.id); } catch {}
  }
}
