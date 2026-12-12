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

  // 1. Liquidity depth (0-28): thin pools slip hard and are easy to rug.
  const liq = t.liquidityUsd || 0;
  add("liquidity", "Liquidity depth", 28 * (1 - logNorm(liq, 2_000, 2_000_000)), 28,
    `$${fmt(liq)} in pool reserves`);

  // 2. Market cap (0-16): micro-caps are fragile.
  const mcap = t.marketCapUsd || t.fdvUsd || 0;
  add("mcap", "Market cap", 16 * (1 - logNorm(mcap, 20_000, 50_000_000)), 16,
    `$${fmt(mcap)} market cap`);

  // 3. Volume / liquidity churn (0-16): turnover far above reserves = wash
  //    trading or a stampede for the exit. Sweet spot is 0.05x-0.8x per day.
  const churn = liq > 0 ? (t.volume24hUsd || 0) / liq : 0;
  const churnRisk = churn <= 0.8 ? churn / 0.8 * 0.25
    : 0.25 + 0.75 * clamp(Math.log10(churn / 0.8) / Math.log10(12), 0, 1);
  add("churn", "Volume / liquidity", 16 * churnRisk, 16,
    `${churn.toFixed(2)}x daily turnover vs reserves`);

  // 4. Price-change extremes (0-16): parabolic or crashing both hurt late buyers.
  const pc = Math.abs(t.priceChange24h || 0);
  const pc1 = Math.abs(t.priceChange1h || 0);
  add("momentum", "Price extremes", 16 * clamp(0.7 * clamp(pc / 220, 0, 1) + 0.3 * clamp(pc1 / 60, 0, 1), 0, 1), 16,
    `${signed(t.priceChange24h)}% in 24h, ${signed(t.priceChange1h)}% in 1h`);

  // 5. Pool age (0-14): most rugs happen in the first days.
  const ageDays = t.poolCreatedAt ? Math.max(0, (now - t.poolCreatedAt) / 86_400_000) : 0;
  add("age", "Pool age", 14 * (1 - logNorm(ageDays + 0.02, 0.02, 180)), 14,
    ageDays < 1 ? `${Math.max(1, Math.round(ageDays * 24))}h old pool` : `${Math.round(ageDays)}d old pool`);

  // 6. Buy/sell imbalance (0-10): one-sided flow warns of distribution.
  const buys = t.buys24h || 0, sells = t.sells24h || 0;
  const total = buys + sells;
  const imbalance = total > 0 ? Math.abs(buys - sells) / total : 0.5;
  add("flow", "Buy/sell imbalance", 10 * clamp((imbalance - 0.15) / 0.7, 0, 1), 10,
    `${buys} buys / ${sells} sells in 24h`);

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
export const signed = (n) => (n == null || isNaN(n) ? "—" : (n > 0 ? "+" : "") + n.toFixed(1));
export const price = (n) => {
  if (n == null || isNaN(n)) return "—";
  if (n >= 1) return "$" + n.toFixed(3);
  if (n >= 0.001) return "$" + n.toFixed(5);
  return "$" + n.toFixed(7).replace(/0+$/, "");
};
