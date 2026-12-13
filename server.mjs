// Longtail Radar server — zero dependencies. `node server.mjs`, open the URL.
// With COINGECKO_API_KEY set, /api/tokens proxies live CoinGecko onchain data
// (key stays server-side). Without it, the client uses the bundled REAL
// snapshot (data/real-snapshot.js), or the fictional demo set with ?demo=1.
// /api/holders proxies read-only Solana RPC for holder concentration.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { mergePools } from "./src/normalize.js";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = process.env.PORT || 4173;
const KEY = process.env.COINGECKO_API_KEY || "";
const CG = "https://pro-api.coingecko.com/api/v3";
const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".mjs": "text/javascript", ".json": "application/json", ".jpg": "image/jpeg",
  ".png": "image/png", ".svg": "image/svg+xml", ".md": "text/plain" };

let cache = { at: 0, body: null };
const holderCache = new Map();

async function cg(path) {
  const r = await fetch(CG + path, { headers: { "x-cg-pro-api-key": KEY, accept: "application/json" } });
  if (!r.ok) throw new Error(`CoinGecko ${r.status} on ${path}`);
  return r.json();
}

async function liveTokens() {
  if (Date.now() - cache.at < 60_000 && cache.body) return cache.body;
  const [trending, fresh] = await Promise.all([
    cg("/onchain/networks/solana/trending_pools?include=base_token&page=1"),
    cg("/onchain/networks/solana/new_pools?include=base_token&page=1"),
  ]);
  const tokens = mergePools([
    { res: trending, sourceList: "trending" },
    { res: fresh, sourceList: "new" },
  ]).slice(0, 40);
  const body = { mode: "live", source: "CoinGecko onchain (Solana trending + new pools)",
    fetchedAt: new Date().toISOString(), tokens };
  cache = { at: Date.now(), body };
  return body;
}

async function rpc(method, params) {
  const r = await fetch(RPC, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!r.ok) throw new Error(`Solana RPC ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || "RPC error");
  return j.result;
}

// Top-10 holder share of supply. Public RPCs rate-limit this call, so every
// failure mode returns {holderTop10Pct: null} and the model scores it neutral.
async function holderConcentration(mint) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint || "")) return { holderTop10Pct: null, reason: "bad mint" };
  const hit = holderCache.get(mint);
  if (hit && Date.now() - hit.at < 300_000) return hit.body;
  let body;
  try {
    const [largest, supply] = await Promise.all([
      rpc("getTokenLargestAccounts", [mint]),
      rpc("getTokenSupply", [mint]),
    ]);
    const total = supply?.value?.uiAmount || 0;
    const top10 = (largest?.value || []).slice(0, 10)
      .reduce((s, a) => s + (a.uiAmount || 0), 0);
    body = total > 0
      ? { holderTop10Pct: Math.min(100, top10 / total * 100), accounts: largest.value.length }
      : { holderTop10Pct: null, reason: "no supply" };
  } catch (e) {
    body = { holderTop10Pct: null, reason: String(e.message || e) };
  }
  holderCache.set(mint, { at: Date.now(), body });
  return body;
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const json = (obj) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(obj)); };
  if (url.pathname === "/api/tokens") {
    if (!KEY) return json({ mode: "snapshot", reason: "COINGECKO_API_KEY not set — bundled real snapshot" });
    try { return json(await liveTokens()); }
    catch (e) { return json({ mode: "snapshot", reason: String(e.message || e) }); }
  }
  if (url.pathname === "/api/holders") return json(await holderConcentration(url.searchParams.get("mint")));
  const path = normalize(join(ROOT, url.pathname === "/" ? "index.html" : url.pathname));
  if (!path.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    const data = await readFile(path);
    res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404); res.end("not found"); }
}).listen(PORT, () => console.log(
  `Longtail Radar → http://localhost:${PORT}  (${KEY ? "LIVE CoinGecko mode" : "REAL snapshot mode — set COINGECKO_API_KEY for live, ?demo=1 for fictional demo"})`));
