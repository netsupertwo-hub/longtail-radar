// Normalize CoinGecko onchain pool objects (verified against the live API
// 2026-12-13). Shared by the server proxy and the snapshot capture script so
// live, snapshot and demo data all reach the UI in exactly the same shape.
//
// Real API notes:
// - include=base_token adds `included[]` token objects whose
//   attributes.address is the mint; without it there is no mint.
// - market_cap_usd is frequently null (all new pools); fdv_usd is present.
// - dex relationship id is a slug ("pumpswap", "pump-fun", "raydium").
// - volume_usd / price_change_percentage / transactions are keyed by
//   m5/m15/m30/h1/h6/h24; transactions carry buys/sells/buyers/sellers.

const DEX_NAMES = {
  "pumpswap": "PumpSwap", "pump-fun": "Pump.fun", "raydium": "Raydium",
  "raydium-clmm": "Raydium CLMM", "orca": "Orca", "meteora": "Meteora",
  "meteora-dlmm": "Meteora DLMM", "jupiter": "Jupiter",
};
export const prettyDex = (id) =>
  DEX_NAMES[id] || (id ? id.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "Solana DEX");

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

export function normalizePool(p, included, sourceList = null) {
  const a = p.attributes || {};
  const baseId = p.relationships?.base_token?.data?.id;
  const base = (included || []).find(i => i.id === baseId)?.attributes || {};
  const nameParts = (a.name || "").split("/").map(s => s.trim());
  const tx = a.transactions?.h24 || {};
  return {
    id: p.id,
    symbol: (base.symbol || nameParts[0] || "?").toUpperCase(),
    name: base.name || nameParts[0] || "Unknown",
    mint: base.address || null,
    poolAddress: a.address || null,
    priceUsd: num(a.base_token_price_usd),
    marketCapUsd: num(a.market_cap_usd),
    fdvUsd: num(a.fdv_usd),
    liquidityUsd: num(a.reserve_in_usd) ?? 0,
    volume24hUsd: num(a.volume_usd?.h24) ?? 0,
    volume1hUsd: num(a.volume_usd?.h1) ?? 0,
    priceChange24h: num(a.price_change_percentage?.h24) ?? 0,
    priceChange1h: num(a.price_change_percentage?.h1) ?? 0,
    poolCreatedAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
    buys24h: tx.buys || 0,
    sells24h: tx.sells || 0,
    buyers24h: tx.buyers || 0,
    sellers24h: tx.sellers || 0,
    uniqueTraders24h: tx.unique_traders || 0,
    dex: prettyDex(p.relationships?.dex?.data?.id),
    quoteSymbol: nameParts[1] || null,
    imageUrl: base.image_url || null,
    coingeckoCoinId: base.coingecko_coin_id || null,
    sourceList,
    holderTop10Pct: null, // filled lazily via Solana RPC when available
    spark: null,
  };
}

export function mergePools(lists) {
  // lists: [{res, sourceList, take}] — dedupe by mint, first occurrence wins
  // (a pool trending AND new keeps its trending slot).
  const seen = new Map();
  for (const { res, sourceList, take = Infinity } of lists) {
    let kept = 0;
    for (const p of res?.data || []) {
      if (kept >= take) break;
      const t = normalizePool(p, res.included, sourceList);
      if (t.mint && !seen.has(t.mint)) { seen.set(t.mint, t); kept++; }
    }
  }
  return [...seen.values()];
}
