// Only exact model matches from the authorized Goo-net catalogue index.
// No arbitrary client-supplied URL, guessed photo ID, or paid API is used.
export const catalogMakers = Object.freeze({
  "トヨタ":"TOYOTA","レクサス":"LEXUS","日産":"NISSAN","ホンダ":"HONDA",
  "マツダ":"MAZDA","スバル":"SUBARU","スズキ":"SUZUKI","ダイハツ":"DAIHATSU",
  "三菱":"MITSUBISHI","光岡自動車":"MITSUOKA","いすゞ":"ISUZU","日野":"HINO",
  "三菱ふそう":"MITSUBISHI_FUSO","UDトラックス":"NISSAN_DIESEL",
  "BMW":"BMW","DS":"DS_AUTOMOBILES","MINI":"MINI","アウディ":"AUDI",
  "アバルト":"ABARTH","アルファロメオ":"ALFA_ROMEO","クライスラー":"CHRYSLER",
  "シトロエン":"CITROEN","ジャガー":"JAGUAR","ジープ":"CHRYSLER_JEEP",
  "スマート":"MCC_SMART","ダッジ":"DODGE","フィアット":"FIAT",
  "フォルクスワーゲン":"VOLKSWAGEN","プジョー":"PEUGEOT","ボルボ":"VOLVO",
  "ポルシェ":"PORSCHE","メルセデス・ベンツ":"MERCEDES_BENZ",
  "ランドローバー":"LAND_ROVER","ルノー":"RENAULT"
});
function decode(s) {
  return s.replace(/&(?:amp|quot|apos|lt|gt|nbsp|#x[0-9a-f]+|#\d+);/gi, entity => {
    const names = {"&amp;":"&","&quot;":'"',"&apos;":"'","&lt;":"<","&gt;":">","&nbsp;":" "};
    if (Object.hasOwn(names, entity.toLowerCase())) return names[entity.toLowerCase()];
    const hex = /^&#x/i.test(entity);
    const point = parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
    return point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
  });
}
function normalize(s) {
  return decode(s).normalize("NFKC").toUpperCase().replace(/\+/g,"PLUS").replace(/[\p{P}\p{Z}\p{S}]/gu,"");
}
function attr(tag, name) {
  const match = tag.match(new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')","i"));
  return match ? decode(match[1] ?? match[2]) : "";
}
export function extractCatalogPhotos(html, slug) {
  const names = new Map(), images = new Map();
  if (!/^[A-Z0-9_]+$/.test(slug)) return new Map();
  const path = new RegExp("^/catalog/" + slug + "/[A-Z0-9_]+/$");
  for (const anchor of html.matchAll(/<a\b([^>]+)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(anchor[1], "href");
    if (!path.test(href)) continue;
    for (const p of anchor[2].matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)) {
      if (attr(p[1], "class").split(/\s+/).includes("model")) {
        const name = normalize(p[2].replace(/<[^>]+>/g,""));
        if (name) names.set(href, name);
      }
    }
    for (const img of anchor[2].matchAll(/<img\b([^>]*)>/gi)) {
      const url = attr(img[1], "data-original") || attr(img[1], "src");
      if (/^https:\/\/catalogphoto\.goo-net\.com\/catalog\/photo\/m\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(url))
        images.set(href, url);
    }
  }
  const result = new Map();
  for (const [href, name] of names) {
    const imageUrl = images.get(href);
    // A normalized name shared by different catalogue entries is ambiguous.
    if (imageUrl) result.set(name, result.has(name) ? null : {imageUrl});
  }
  return result;
}
export function catalogPhotoFor(photos, model) {
  return photos.get(normalize(model)) ?? null;
}
