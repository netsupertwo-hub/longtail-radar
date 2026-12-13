import { scoreToken, fmt, signed, price } from "./model.js";
import { snapshotTokens } from "../data/snapshot.js";
import { REAL_SNAPSHOT } from "../data/real-snapshot.js";
import { buildBrief } from "./brief.js";
import { hasPhantom, connectPhantom, inspectAddress } from "./solana.js";

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
let tokens = [], mode = "snapshot", selected = null, filter = "all", wallet = null;
let capturedAt = null, query = "";
// Real token names/symbols are untrusted input — escape before innerHTML.
const esc = (v) => String(v ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function load() {
  // Three honest modes: live (CoinGecko key), snapshot (real captured data,
  // default without a key), demo (fictional set, ?demo=1).
  if (params.get("demo") === "1") {
    tokens = snapshotTokens(); mode = "demo";
  } else {
    try {
      const r = await fetch("/api/tokens");
      const j = await r.json();
      if (j.mode === "live" && j.tokens?.length) {
        tokens = j.tokens; mode = "live"; capturedAt = j.fetchedAt;
      }
    } catch { /* file:// or no server — real snapshot below */ }
    if (!tokens.length) {
      tokens = REAL_SNAPSHOT.tokens.map(t => ({ ...t }));
      mode = "snapshot"; capturedAt = REAL_SNAPSHOT.capturedAt;
    }
  }
  // Snapshot scores are computed as of capture time so ages stay truthful.
  const asOf = mode === "snapshot" && capturedAt ? Date.parse(capturedAt) : Date.now();
  tokens.forEach(t => t.score = scoreToken(t, asOf));
  tokens.sort((a, b) => b.score.opportunity - a.score.opportunity);

  const badge = $("#modeBadge");
  const when = capturedAt ? new Date(capturedAt).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "";
  badge.textContent = mode === "live" ? "● LIVE · COINGECKO"
    : mode === "snapshot" ? `REAL SNAPSHOT · ${when}` : "DEMO · FICTIONAL";
  badge.className = "badge " + mode;
  badge.title = mode === "live" ? "Live CoinGecko onchain data"
    : mode === "snapshot" ? "Real CoinGecko data captured " + when + " — set COINGECKO_API_KEY for live"
    : "Fictional demo tokens (?demo=1)";

  const sym = params.get("sym");
  selected = tokens.find(t => t.symbol === sym) || tokens[0];
  renderStats(); renderTable(); renderDetail(); renderBrief(); renderWallet();
  const view = params.get("view");
  if (view) switchTab(view);
  if (params.get("wallet") === "demo") showDemoWallet();
  loadHolders(selected);
}

// Holder concentration is fetched lazily per token (Solana RPC rate-limits
// getTokenLargestAccounts); failure leaves the neutral score and says so.
async function loadHolders(t) {
  // Live mode only: snapshot data stays frozen as captured, demo is fictional.
  if (mode !== "live" || !t?.mint || t.holderTop10Pct != null || t._holdersTried) return;
  t._holdersTried = true;
  try {
    const j = await (await fetch("/api/holders?mint=" + encodeURIComponent(t.mint))).json();
    if (j.holderTop10Pct != null) {
      t.holderTop10Pct = j.holderTop10Pct;
      const asOf = mode === "snapshot" && capturedAt ? Date.parse(capturedAt) : Date.now();
      t.score = scoreToken(t, asOf);
      renderStats(); renderTable(); if (selected === t) renderDetail();
    }
  } catch { /* keep neutral */ }
}

function renderStats() {
  const extreme = tokens.filter(t => t.score.grade === "EXTREME").length;
  const fresh = tokens.filter(t => t.score.ageDays < 2).length;
  const vol = tokens.reduce((s, t) => s + (t.volume24hUsd || 0), 0);
  const med = [...tokens].sort((a, b) => a.score.risk - b.score.risk)[Math.floor(tokens.length / 2)].score.risk;
  $("#stats").innerHTML = [
    [tokens.length, "Pools tracked"], ["$" + fmt(vol), "24h volume"],
    [med + "/100", "Median risk"], [extreme, "Extreme risk"], [fresh, "Pools <48h old"],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("");
}

function visible() {
  let list = tokens;
  if (filter === "fresh") list = list.filter(t => t.score.ageDays < 2);
  else if (filter === "risky") list = list.filter(t => t.score.risk >= 55);
  else if (filter === "watch") list = [...list].sort((a, b) => b.score.opportunity - a.score.opportunity).slice(0, 8);
  if (query) list = list.filter(t =>
    (t.symbol + " " + t.name + " " + (t.mint || "")).toLowerCase().includes(query));
  return list;
}

function renderTable() {
  $("#rows").innerHTML = visible().map(t => `
    <tr data-id="${esc(t.id)}" class="${selected?.id === t.id ? "sel" : ""}">
      <td class="tok"><span class="sym">${esc(t.symbol)}</span>${t.sourceList === "new" ? '<span class="newtag">NEW</span>' : ""}<small>${esc(t.name)} · ${esc(t.dex)}</small></td>
      <td>${price(t.priceUsd)}</td>
      <td class="${t.priceChange24h >= 0 ? "up" : "down"}">${signed(t.priceChange24h)}%</td>
      <td>$${fmt(t.liquidityUsd)}</td><td>$${fmt(t.marketCapUsd || t.fdvUsd)}</td>
      <td>${t.score.churn.toFixed(2)}x</td>
      <td>${t.score.ageDays < 1 ? Math.max(1, Math.round(t.score.ageDays * 24)) + "h" : t.score.ageDays >= 730 ? (t.score.ageDays / 365).toFixed(1) + "y" : Math.round(t.score.ageDays) + "d"}</td>
      <td><span class="pill ${t.score.grade}">${t.score.risk} ${t.score.grade}</span></td>
      <td class="opp">${t.score.opportunity}</td>
    </tr>`).join("");
  document.querySelectorAll("#rows tr").forEach(tr =>
    tr.onclick = () => { selected = tokens.find(t => t.id === tr.dataset.id); renderTable(); renderDetail(); switchTab("detail"); loadHolders(selected); });
}

function sparkSvg(t) {
  if (!t.spark) return "";
  const max = Math.max(...t.spark), min = Math.min(...t.spark);
  const pts = t.spark.map((v, i) => `${(i / 23 * 300).toFixed(1)},${(52 - (v - min) / (max - min || 1) * 46).toFixed(1)}`).join(" ");
  const col = t.priceChange24h >= 0 ? "#34d399" : "#f87171";
  return `<svg class="spark" width="100%" height="58" viewBox="0 0 300 58" preserveAspectRatio="none">
    <polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.5"/></svg>`;
}

function renderDetail() {
  const t = selected; if (!t) return;
  $("#tab-detail").innerHTML = `
    <div class="detail-head">
      <div><h3>${esc(t.symbol)}</h3><small>${esc(t.name)} · ${esc(t.dex)} · Solana${t.sourceList ? " · " + t.sourceList + " pools" : ""}</small></div>
      <div class="big-risk"><b style="color:var(--${t.score.risk >= 70 ? "red" : t.score.risk >= 50 ? "orange" : t.score.risk >= 30 ? "amber" : "green"})">${t.score.risk}</b><span>RISK / 100 · ${t.score.grade}</span></div>
    </div>
    ${sparkSvg(t)}
    <div class="flags">${t.score.flags.length
      ? t.score.flags.map(f => `<span class="flag">⚠ ${f}</span>`).join("")
      : `<span class="flag ok">✓ no red flags</span>`}</div>
    <div class="kv">
      <div><span>Price</span><b>${price(t.priceUsd)}</b></div>
      <div><span>24h / 1h</span><b>${signed(t.priceChange24h)}% / ${signed(t.priceChange1h)}%</b></div>
      <div><span>Liquidity</span><b>$${fmt(t.liquidityUsd)}</b></div>
      <div><span>Volume 24h</span><b>$${fmt(t.volume24hUsd)}</b></div>
      <div><span>Market cap</span><b>${t.marketCapUsd ? "$" + fmt(t.marketCapUsd) : "n/a"}</b></div>
      <div><span>FDV</span><b>$${fmt(t.fdvUsd)}</b></div>
      <div><span>Opportunity</span><b>${t.score.opportunity}/100</b></div>
      <div><span>Buys / sells</span><b>${t.buys24h.toLocaleString()} / ${t.sells24h.toLocaleString()}</b></div>
      <div><span>Unique traders 24h</span><b>${t.uniqueTraders24h ? t.uniqueTraders24h.toLocaleString() : "—"}</b></div>
      <div><span>Top-10 holders</span><b>${t.holderTop10Pct != null ? t.holderTop10Pct.toFixed(1) + "% of supply" : "unknown"}</b></div>
    </div>
    <h4 style="margin:6px 0">Why this score — open model</h4>
    ${t.score.parts.map(p => `
      <div class="bar-row"><span>${p.label}</span>
        <div class="bar"><i style="width:${(p.points / p.max * 100).toFixed(0)}%"></i></div>
        <em>${p.points}/${p.max}</em></div>
      <div class="note" style="margin:-3px 0 4px 138px">${p.note}</div>`).join("")}
    <p class="note">Mint: ${esc(t.mint || "—")}${t.poolAddress ? `<br>Pool: ${esc(t.poolAddress)}` : ""}
      ${t.mint && mode !== "demo" ? `<br><a href="https://solscan.io/token/${esc(t.mint)}" target="_blank" rel="noreferrer">Solscan</a>
      ${t.poolAddress ? ` · <a href="https://www.geckoterminal.com/solana/pools/${esc(t.poolAddress)}" target="_blank" rel="noreferrer">GeckoTerminal</a>` : ""}` : ""}
      <br>Data by CoinGecko · ${mode === "live" ? "live" : mode === "snapshot" ? "real snapshot " + esc(capturedAt || "") : "fictional demo"}</p>`;
}

function renderBrief() {
  $("#tab-brief").innerHTML = `<div class="brief">
    <h3>🤖 Agent brief — ${new Date().toLocaleDateString("en-CA")}</h3>
    ${buildBrief(tokens, mode).map(s => `<h4>${s.h}</h4>` +
      (s.p ? `<p>${s.p}</p>` : `<ul>${s.list.map(i => `<li>${i}</li>`).join("")}</ul>`)).join("")}
    <p class="note">Generated by Longtail Radar from ${mode === "live" ? "live CoinGecko" : mode === "snapshot" ? "real CoinGecko snapshot (" + esc(capturedAt || "") + ")" : "fictional demo"} data. Every number traces to the radar table.</p>
  </div>`;
}

function renderWallet() {
  $("#tab-wallet").innerHTML = `<div class="wallet">
    <h3>Wallet risk check</h3>
    <p class="note" style="margin:6px 0">Read-only via Solana RPC. Connecting Phantom only shares your address — never a signature.</p>
    <button class="btn primary" id="wConnect">${hasPhantom() ? "Connect Phantom" : "Phantom not detected"}</button>
    <input id="wAddr" placeholder="…or paste any Solana address">
    <button class="btn" id="wInspect">Inspect address</button>
    <button class="btn" id="wDemo">Try demo wallet</button>
    <div id="wResult"></div>
  </div>`;
  $("#wConnect").onclick = async () => {
    try { showWallet(await inspectAddress(await connectPhantom())); }
    catch (e) { $("#wResult").innerHTML = `<div class="warn">${e.message}</div>`; }
  };
  $("#wInspect").onclick = async () => {
    const a = $("#wAddr").value.trim(); if (!a) return;
    $("#wResult").innerHTML = `<p class="note">Reading Solana RPC…</p>`;
    try { showWallet(await inspectAddress(a)); }
    catch (e) { $("#wResult").innerHTML = `<div class="warn">RPC error: ${e.message}</div>`; }
  };
  $("#wDemo").onclick = showDemoWallet;
  if (wallet) showWallet(wallet);
}

function showDemoWallet() {
  // Built from whatever is on the radar right now (live/snapshot/demo), so
  // the warning banner always demonstrates against real scored tokens.
  const byRisk = [...tokens].sort((a, b) => b.score.risk - a.score.risk);
  const picks = [byRisk[0], byRisk[1],
    [...tokens].sort((a, b) => b.score.opportunity - a.score.opportunity)[0],
    [...tokens].sort((a, b) => a.score.risk - b.score.risk)[0]]
    .filter((t, i, a) => t && a.indexOf(t) === i);
  wallet = { address: "DemoWa11et1111111111111111111111111111111", sol: 4.286, demo: true,
    holdings: picks.map((t, i) => ({ symbol: t.symbol, mint: t.mint,
      amount: Math.round([1_850_000, 482_000, 91_500, 212][i] || 10_000) })) };
  switchTab("wallet"); showWallet(wallet);
}

function showWallet(w) {
  wallet = w;
  const rows = w.holdings.map(h => {
    const t = tokens.find(x => x.mint === h.mint || x.symbol === h.symbol);
    const value = t ? h.amount * (t.priceUsd || 0) : null;
    return { ...h, t, value };
  }).sort((a, b) => (b.value || 0) - (a.value || 0));
  const total = rows.reduce((s, r) => s + (r.value || 0), 0);
  const risky = rows.filter(r => r.t && r.t.score.risk >= 55);
  const el = $("#wResult"); if (!el) return;
  el.innerHTML = `
    <p class="note" style="margin-top:14px">${w.demo ? "DEMO wallet · " : ""}${w.address}</p>
    <div class="kv">
      <div><span>SOL balance</span><b>${w.sol.toFixed(3)} SOL</b></div>
      <div><span>Radar-matched value</span><b>$${fmt(total)}</b></div>
    </div>
    ${risky.length ? `<div class="warn">⚠ ${risky.length} holding${risky.length > 1 ? "s" : ""} grade HIGH/EXTREME risk: ${risky.map(r => esc(r.t.symbol) + " (" + r.t.score.risk + ")").join(", ")}. Consider trimming before liquidity disappears.</div>` : ""}
    ${rows.map(r => `<div class="row">
      <div><b>${esc(r.t ? r.t.symbol : (r.symbol || (r.mint || "").slice(0, 6) + "…"))}</b>
        <small>${fmt(r.amount)} tokens${r.t ? " · " + esc(r.t.name) : " · not on radar"}</small></div>
      <div style="text-align:right">${r.value != null ? "<b>$" + fmt(r.value) + "</b>" : ""}
        ${r.t ? `<small><span class="pill ${r.t.score.grade}">${r.t.score.risk} ${r.t.score.grade}</span></small>` : ""}</div>
    </div>`).join("")}
    <p class="note">Balances via Solana mainnet RPC · Prices &amp; risk by CoinGecko data + open model</p>`;
}

function switchTab(name) {
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
  ["detail", "brief", "wallet"].forEach(n => $("#tab-" + n).classList.toggle("hidden", n !== name));
}
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => switchTab(b.dataset.tab));
document.querySelectorAll("#filters button").forEach(b => b.onclick = () => {
  filter = b.dataset.f;
  document.querySelectorAll("#filters button").forEach(x => x.classList.toggle("on", x === b));
  renderTable();
});
$("#connectBtn").onclick = async () => {
  switchTab("wallet");
  try { showWallet(await inspectAddress(await connectPhantom())); }
  catch (e) { $("#wResult").innerHTML = `<div class="warn">${e.message}</div>`; }
};

$("#search")?.addEventListener("input", (e) => { query = e.target.value.trim().toLowerCase(); renderTable(); });

load();
