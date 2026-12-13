// Rule-based agent brief. Every number is computed from the token data —
// the agent never invents a figure. Works identically on demo and live data.
import { fmt, signed } from "./model.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function buildBrief(tokens, mode) {
  const byRisk = [...tokens].sort((a, b) => b.score.risk - a.score.risk);
  const byOpp = [...tokens].sort((a, b) => b.score.opportunity - a.score.opportunity);
  const movers = [...tokens].sort((a, b) => Math.abs(b.priceChange24h) - Math.abs(a.priceChange24h));
  const extreme = tokens.filter(t => t.score.grade === "EXTREME");
  const fresh = tokens.filter(t => t.score.ageDays < 2);
  const totalVol = tokens.reduce((s, t) => s + (t.volume24hUsd || 0), 0);
  const medianRisk = [...tokens].sort((a, b) => a.score.risk - b.score.risk)[Math.floor(tokens.length / 2)].score.risk;

  const lines = [];
  lines.push({
    h: "Market pulse",
    p: `Radar is tracking ${tokens.length} Solana long-tail pools (${mode === "live" ? "live CoinGecko data" : mode === "snapshot" ? "real CoinGecko snapshot — add a key for live data" : "fictional demo data"}). ` +
       `Combined 24h volume is $${fmt(totalVol)} and median risk is ${medianRisk}/100. ` +
       `${extreme.length} pool${extreme.length === 1 ? "" : "s"} grade EXTREME and ${fresh.length} are under 48 hours old — ` +
       `that is where most long-tail losses happen.`,
  });

  const m = movers[0];
  lines.push({
    h: "Biggest mover",
    p: `${esc(m.symbol)} moved ${signed(m.priceChange24h)}% in 24h on $${fmt(m.volume24hUsd)} volume against ` +
       `$${fmt(m.liquidityUsd)} of liquidity (${m.score.churn.toFixed(2)}x churn). Risk ${m.score.risk}/100 (${m.score.grade})` +
       (m.score.flags.length ? ` — flags: ${m.score.flags.join(", ")}.` : "."),
  });

  lines.push({
    h: "Riskiest right now",
    list: byRisk.slice(0, 3).map(t =>
      `${esc(t.symbol)} — risk ${t.score.risk}/100, $${fmt(t.liquidityUsd)} liquidity, ${signed(t.priceChange24h)}% 24h` +
      (t.score.flags.length ? ` (${t.score.flags.slice(0, 2).join(", ")})` : "")),
  });

  lines.push({
    h: "Watchlist (momentum you can trade)",
    list: byOpp.slice(0, 3).map(t =>
      `${esc(t.symbol)} — opportunity ${t.score.opportunity}/100, risk ${t.score.risk}/100 (${t.score.grade}), ` +
      `$${fmt(t.liquidityUsd)} liquidity, ${signed(t.priceChange24h)}% 24h`),
  });

  const sellPressure = tokens.filter(t => t.score.flags.includes("sell pressure"));
  lines.push({
    h: "Agent note",
    p: sellPressure.length
      ? `${sellPressure.map(t => esc(t.symbol)).join(", ")} show${sellPressure.length === 1 ? "s" : ""} heavy sell pressure (sells > 1.8x buys). ` +
        `In the long tail, one-sided flow plus thin liquidity usually means distribution, not dip-buying. Size accordingly — or don't.`
      : `No pool currently shows extreme one-sided sell flow. The main hazard today is youth: ` +
        `${fresh.length} pools are under 48h old, and pool age is the single best rug predictor in this model.`,
  });
  return lines;
}
