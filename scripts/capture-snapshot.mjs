// Capture a real, timestamped CoinGecko snapshot into data/real-snapshot.js
// so judges without an API key still see genuine market data (clearly
// labelled with its capture time in the UI), alongside the fictional demo.
//
// Usage:
//   COINGECKO_API_KEY=... node scripts/capture-snapshot.mjs
//   node scripts/capture-snapshot.mjs trending.json new.json [capturedAtISO]
// (the second form replays previously downloaded API responses)
import { readFileSync, writeFileSync } from "node:fs";
import { mergePools } from "../src/normalize.js";

const CG = "https://pro-api.coingecko.com/api/v3";
async function cg(path) {
  const r = await fetch(CG + path, {
    headers: { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY || "", accept: "application/json" },
  });
  if (!r.ok) throw new Error(`CoinGecko ${r.status} on ${path}`);
  return r.json();
}

const [trendFile, newFile, capturedArg] = process.argv.slice(2);
const trending = trendFile ? JSON.parse(readFileSync(trendFile, "utf8"))
  : await cg("/onchain/networks/solana/trending_pools?include=base_token&page=1");
const fresh = newFile ? JSON.parse(readFileSync(newFile, "utf8"))
  : await cg("/onchain/networks/solana/new_pools?include=base_token&page=1");
const capturedAt = capturedArg || new Date().toISOString();

// 16 trending + 8 brand-new pools = 24, deduped by mint.
const tokens = mergePools([
  { res: trending, sourceList: "trending", take: 16 },
  { res: fresh, sourceList: "new", take: 8 },
]);

const out = `// REAL CoinGecko snapshot — captured ${capturedAt} from
// /onchain/networks/solana/trending_pools + new_pools (include=base_token),
// normalized by src/normalize.js via scripts/capture-snapshot.mjs.
// This is genuine market data frozen at capture time; the UI labels it
// "REAL SNAPSHOT" with this timestamp. Set COINGECKO_API_KEY for live data,
// or open ?demo=1 for the fictional offline demo set.

export const REAL_SNAPSHOT = {
  capturedAt: ${JSON.stringify(capturedAt)},
  source: "CoinGecko onchain API — Solana trending + new pools",
  tokens: ${JSON.stringify(tokens, null, 1)},
};
`;
writeFileSync(new URL("../data/real-snapshot.js", import.meta.url), out);
console.log(`Wrote ${tokens.length} real pools captured ${capturedAt}`);
