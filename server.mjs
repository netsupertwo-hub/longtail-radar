// Longtail Radar server — zero dependencies. `node server.mjs`, open the URL.
// With COINGECKO_API_KEY set, /api/tokens proxies live CoinGecko onchain data
// (key stays server-side). Without it, the client uses the bundled demo snapshot.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = process.env.PORT || 4173;
const KEY = process.env.COINGECKO_API_KEY || "";
const CG = "https://pro-api.coingecko.com/api/v3";
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".mjs": "text/javascript", ".json": "application/json", ".jpg": "image/jpeg",
  ".png": "image/png", ".svg": "image/svg+xml", ".md": "text/plain" };

let cache = { at: 0, body: null };

async function cg(path) {
  const r = await fetch(CG + path, { headers: { "x-cg-pro-api-key": KEY, accept: "application/json" } });
  if (!r.ok) throw new Error(`CoinGecko ${r.status} on ${path}`);
  return r.json();
}

function normalizePool(p, included) {
  const a = p.attributes || {};
  const baseId = p.relationships?.base_token?.data?.id;
  const base = included?.find(i => i.id === baseId)?.attributes || {};
  const nameParts = (a.name || "").split("/").map(s => s.trim());
  return {
    id: p.id,
    symbol: (base.symbol || nameParts[0] || "?").toUpperCase(),
    name: base.name || nameParts[0] || "Unknown",
    mint: base.address || null,
    poolAddress: a.address || null,
    priceUsd: parseFloat(a.base_token_price_usd) || null,
    marketCapUsd: parseFloat(a.market_cap_usd) || null,
    fdvUsd: parseFloat(a.fdv_usd) || null,
    liquidityUsd: parseFloat(a.reserve_in_usd) || 0,
    volume24hUsd: parseFloat(a.volume_usd?.h24) || 0,
    priceChange24h: parseFloat(a.price_change_percentage?.h24) || 0,
    priceChange1h: parseFloat(a.price_change_percentage?.h1) || 0,
    poolCreatedAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
    buys24h: a.transactions?.h24?.buys || 0,
    sells24h: a.transactions?.h24?.sells || 0,
    dex: p.relationships?.dex?.data?.id || "Solana DEX",
    spark: null,
  };
}

async function liveTokens() {
  if (Date.now() - cache.at < 60_000 && cache.body) return cache.body;
  const [trending, fresh] = await Promise.all([
    cg("/onchain/networks/solana/trending_pools?include=base_token&page=1"),
    cg("/onchain/networks/solana/new_pools?include=base_token&page=1"),
  ]);
  const seen = new Map();
  for (const res of [trending, fresh])
    for (const p of res.data || []) {
      const t = normalizePool(p, res.included);
      if (t.mint && !seen.has(t.mint)) seen.set(t.mint, t);
    }
  const body = { mode: "live", source: "CoinGecko onchain (Solana trending + new pools)",
    fetchedAt: new Date().toISOString(), tokens: [...seen.values()].slice(0, 40) };
  cache = { at: Date.now(), body };
  return body;
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/tokens") {
    res.setHeader("content-type", "application/json");
    if (!KEY) return res.end(JSON.stringify({ mode: "demo", reason: "COINGECKO_API_KEY not set" }));
    try { return res.end(JSON.stringify(await liveTokens())); }
    catch (e) { return res.end(JSON.stringify({ mode: "demo", reason: String(e.message || e) })); }
  }
  const path = normalize(join(ROOT, url.pathname === "/" ? "index.html" : url.pathname));
  if (!path.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    const data = await readFile(path);
    res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404); res.end("not found"); }
}).listen(PORT, () => console.log(
  `Longtail Radar → http://localhost:${PORT}  (${KEY ? "LIVE CoinGecko mode" : "DEMO snapshot mode — set COINGECKO_API_KEY for live"})`));
