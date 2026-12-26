import catalogIndex from "../../../data/catalog-photos.json" with { type: "json" };
import { catalogMakers, extractCatalogPhotos, catalogPhotoFor } from "../_lib/vehiclePhoto.js";

const cache = new Map();
const ttl = 3600_000;

async function photos(slug) {
  const previous = cache.get(slug);
  if (previous && previous.until > Date.now()) return previous.promise;
  const promise = (async () => {
    const response = await fetch("https://www.goo-net.com/catalog/" + slug + "/", {
      signal: AbortSignal.timeout(8000), redirect: "error",
      next: { revalidate: 3600 },
      headers: { accept: "text/html" },
    });
    if (!response.ok) throw new Error("catalogue unavailable");
    const body = new Uint8Array(await response.arrayBuffer());
    if (body.length > 3_000_000) throw new Error("catalogue too large");
    // A script's charset applies only to that script, never the catalogue.
    const head = new TextDecoder("latin1").decode(body.subarray(0, 4096));
    const charset = response.headers.get("content-type")?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]
      ?? head.match(/<meta\b[^>]*?charset\s*=\s*["']?([\w-]+)/i)?.[1]
      ?? "euc-jp";
    return extractCatalogPhotos(new TextDecoder(charset).decode(body), slug);
  })();
  cache.set(slug, {until:Date.now()+ttl,promise});
  try { return await promise; }
  catch (err) {
    if (cache.get(slug)?.promise === promise) cache.delete(slug);
    throw err;
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const maker = searchParams.get("maker") ?? "";
  const model = searchParams.get("model") ?? "";
  if (!Object.hasOwn(catalogMakers, maker) || !model || model.length > 100)
    return Response.json({imageUrl:null}, {status:400});
  try {
    // Exact model URLs captured from the same maker indexes. The catalogue
    // HTML can time out from Vercel even while the image CDN is reachable.
    const entries = catalogIndex[maker];
    const matches = entries && Object.keys(entries).filter(name =>
      name.normalize("NFKC").replace(/\s/g, "") === model.normalize("NFKC").replace(/\s/g, ""));
    if (matches?.length === 1) {
      return Response.json({imageUrl: "https://catalogphoto.goo-net.com/catalog/photo/m/" + entries[matches[0]]},
        {headers: {"Cache-Control":"public, max-age=3600"}});
    }
    const image = catalogPhotoFor(await photos(catalogMakers[maker]), model);
    return Response.json(image ?? {imageUrl:null}, {
      headers: {"Cache-Control":"public, max-age=3600"},
    });
  } catch {
    // The diagnosis and its text remain available when the catalogue is unavailable.
    return Response.json({imageUrl:null}, {headers:{"Cache-Control":"no-store"}});
  }
}
