// Longtail Radar — transparent risk model. No token names are special-cased;
// every score is a pure function of the numbers below. See README for formula.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// log-scale helper: returns 0 at `lo`, 1 at `hi` (for positive values)
const logNorm = (v, lo, hi) => {
  if (!(v > 0)) return 0;
  return clamp((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1);
};

export function scoreToken(t, now = Date.now()) {
  const parts = [];
  const add = (key, label, points, max, note) =>
    parts.push({ key, label, points: Math.round(points * 10) / 10, max, note });

  // 1. Liquidity depth (0-24): thin pools slip hard and are easy to rug.
  const liq = t.liquidityUsd || 0;
  add("liquidity", "Liquidity depth", 24 * (1 - logNorm(liq, 2_000, 2_000_000)), 24,
    `$${fmt(liq)} in pool reserves`);

  // 2. Market cap (0-14): micro-caps are fragile.
  const mcap = t.marketCapUsd || t.fdvUsd || 0;
  add("mcap", "Market cap", 14 * (1 - logNorm(mcap, 20_000, 50_000_000)), 14,
    `$${fmt(mcap)} ${t.marketCapUsd ? "market cap" : "FDV (mcap n/a)"}`);

  // 3. Volume / liquidity churn (0-14): turnover far above reserves = wash
  //    trading or a stampede for the exit. Sweet spot is 0.05x-0.8x per day.
  const churn = liq > 0 ? (t.volume24hUsd || 0) / liq : 0;
  const churnRisk = churn <= 0.8 ? churn / 0.8 * 0.25
    : 0.25 + 0.75 * clamp(Math.log10(churn / 0.8) / Math.log10(12), 0, 1);
  add("churn", "Volume / liquidity", 14 * churnRisk, 14,
    `${churn.toFixed(2)}x daily turnover vs reserves`);

  // 4. Price-change extremes (0-14): parabolic or crashing both hurt late buyers.
  const pc = Math.abs(t.priceChange24h || 0);
  const pc1 = Math.abs(t.priceChange1h || 0);
  add("momentum", "Price extremes", 14 * clamp(0.7 * clamp(pc / 220, 0, 1) + 0.3 * clamp(pc1 / 60, 0, 1), 0, 1), 14,
    `${signed(t.priceChange24h)}% in 24h, ${signed(t.priceChange1h)}% in 1h`);

  // 5. Pool age (0-12): most rugs happen in the first days.
  const ageDays = t.poolCreatedAt ? Math.max(0, (now - t.poolCreatedAt) / 86_400_000) : 0;
  add("age", "Pool age", 12 * (1 - logNorm(ageDays + 0.02, 0.02, 180)), 12,
    ageDays < 1 ? `${Math.max(1, Math.round(ageDays * 24))}h old pool` : `${Math.round(ageDays)}d old pool`);

  // 6. Buy/sell imbalance (0-8): one-sided flow warns of distribution.
  const buys = t.buys24h || 0, sells = t.sells24h || 0;
  const total = buys + sells;
  const imbalance = total > 0 ? Math.abs(buys - sells) / total : 0.5;
  add("flow", "Buy/sell imbalance", 8 * clamp((imbalance - 0.15) / 0.7, 0, 1), 8,
    `${buys} buys / ${sells} sells in 24h`);

  // 7. Holder concentration (0-14): if the top-10 wallets hold most of the
  //    supply, one exit can zero the pool. Read live via Solana RPC
  //    (getTokenLargestAccounts / getTokenSupply); when unknown we score a
  //    neutral half and say so — never silently assume safety.
  const top10 = t.holderTop10Pct;
  if (top10 == null) {
    add("holders", "Holder concentration", 7, 14, "top-10 share unknown (RPC unavailable) — neutral score");
  } else {
    add("holders", "Holder concentration",
      14 * clamp((top10 - 15) / 65, 0, 1), 14,
      `top-10 wallets hold ${top10.toFixed(1)}% of supply`);
  }

  const risk = Math.round(clamp(parts.reduce((s, p) => s + p.points, 0), 0, 100));
  const grade = risk < 30 ? "LOW" : risk < 50 ? "GUARDED" : risk < 70 ? "HIGH" : "EXTREME";

  // Opportunity: momentum you can actually trade — needs liquidity, hates risk.
  const mom = clamp((t.priceChange24h || 0) / 120, -1, 1);
  const tradable = logNorm(liq, 10_000, 1_000_000);
  const opportunity = Math.round(clamp(50 + 34 * mom * tradable + 16 * tradable - 0.45 * risk, 0, 100));

  const flags = [];
  if (liq < 25_000) flags.push("thin liquidity");
  if (ageDays < 2) flags.push("brand-new pool");
  if (churn > 3) flags.push("extreme churn");
  if (pc > 150) flags.push("parabolic move");
  if ((t.priceChange24h || 0) < -45) flags.push("crashing");
  if (total > 0 && sells > buys * 1.8) flags.push("sell pressure");
  if (t.fdvUsd && t.marketCapUsd && t.fdvUsd > t.marketCapUsd * 4) flags.push("FDV >> mcap");
  if (top10 != null && top10 > 50) flags.push("top-10 hold >50%");
  if (total > 0 && total < 30) flags.push("almost no trades");

  return { risk, grade, opportunity, parts, flags, churn, ageDays };
}

export function fmt(n) {
  if (n == null || isNaN(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(a < 10 ? 2 : 0);
}
export const signed = (n) => (n == null || isNaN(n) ? "—"
  : (n > 0 ? "+" : "") + (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(1)));
export const price = (n) => {
  if (n == null || isNaN(n)) return "—";
  if (n >= 1) return "$" + n.toFixed(3);
  if (n >= 0.001) return "$" + n.toFixed(5);
  if (n >= 0.000001) return "$" + n.toFixed(8).replace(/0+$/, "");
  return "$" + n.toExponential(2); // e.g. $1.23e-9, common in the long tail
};
