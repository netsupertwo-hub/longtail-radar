# Longtail Radar ◎

**A Solana long-tail token risk agent.** It scans trending and brand-new Solana
pools, scores every token 0–100 for rug/crash risk with a fully open model,
writes a daily agent brief from the data, and checks your own wallet for
holdings that grade HIGH or EXTREME — before the liquidity disappears.

Built during the **CoinGecko × Superteam “Long Tail” hackathon** (started
2026-12-12), AI Agents track.

![Dashboard](screenshots/1-cover.jpg)

## Run it (30 seconds, zero dependencies)

```bash
node server.mjs
# → http://localhost:4173
```

No install step, no build. Node 18+ only.

**Live mode** — add your CoinGecko key and restart; the badge flips from
`DEMO SNAPSHOT` to `● LIVE · COINGECKO` and the radar fills with real pools:

```bash
COINGECKO_API_KEY=your_key_here node server.mjs
```

Without a key the app runs on a bundled, clearly-labelled **demo snapshot**
(fictional tokens, realistic long-tail distributions) so anyone can evaluate
the full product offline. The key never reaches the browser — the server
proxies CoinGecko and caches for 60s.

## How CoinGecko API is used

CoinGecko data is the product's core input, via the onchain endpoints
(Analyst plan):

- `GET /onchain/networks/solana/trending_pools?include=base_token`
- `GET /onchain/networks/solana/new_pools?include=base_token`

From each pool we use: base-token price, market cap, FDV, reserve (liquidity)
USD, 24h volume, 1h/24h price change, pool creation time, and 24h buy/sell
transaction counts. Those fields drive the risk model, the opportunity score,
the agent brief, and wallet valuation. Base URL
`https://pro-api.coingecko.com/api/v3`, auth via `x-cg-pro-api-key` header
(server-side only, see `.env.example`). Every data screen carries
“Data by CoinGecko” attribution.

## How Solana is used

- **Phantom connect** (`window.solana`) — read-only: connecting shares only
  your public address. The app never requests a transaction signature.
- **Solana mainnet RPC** (`api.mainnet-beta.solana.com`): `getBalance` and
  `getTokenAccountsByOwner` (jsonParsed) to read SOL + SPL token holdings.
- Holdings are matched by mint against the radar; each matched holding shows
  its USD value and risk grade, with a warning banner for HIGH/EXTREME bags.
- No wallet? Paste any Solana address to inspect it, or try the demo wallet.

## The risk model (open, no black box)

Risk 0–100, higher = riskier. Pure function of the data — no token is
hardcoded or special-cased (`src/model.js`, ~80 lines):

| Component | Max | What it captures |
|---|---|---|
| Liquidity depth | 28 | Log-scaled pool reserves $2K→$2M; thin pools slip and rug easily |
| Market cap | 16 | Log-scaled $20K→$50M; micro-caps are fragile |
| Volume / liquidity churn | 16 | Daily turnover vs reserves; >0.8x/day escalates (wash trading / exit stampede) |
| Price extremes | 16 | \|24h\| and \|1h\| moves; parabolic and crashing both hurt late buyers |
| Pool age | 14 | Log-scaled hours→180d; most rugs happen in the first days |
| Buy/sell imbalance | 10 | One-sided 24h flow = distribution warning |

Grades: **LOW** <30 · **GUARDED** 30–49 · **HIGH** 50–69 · **EXTREME** ≥70.
Red flags are derived too (thin liquidity, brand-new pool, extreme churn,
parabolic move, sell pressure, FDV ≫ mcap). A separate **opportunity score**
rewards momentum only when there's enough liquidity to actually trade it.

Sanity check on the demo snapshot: a 3-hour-old pool with $4.2K liquidity
up +540% scores **89 EXTREME**; a 600-day-old $6.8M-liquidity stable-yield
pool scores **2 LOW**.

## The agent brief

`src/brief.js` generates a written daily brief — market pulse, biggest mover,
riskiest pools, watchlist, and an agent note — rule-based, with **every number
computed from the same data shown in the table**. It never invents a figure,
in demo or live mode.

## Screenshots

| Radar + token detail | Agent brief | Wallet risk check |
|---|---|---|
| ![detail](screenshots/2-detail.jpg) | ![brief](screenshots/3-brief.jpg) | ![wallet](screenshots/4-wallet.jpg) |

## Project layout

```
server.mjs        zero-dep server + CoinGecko proxy (key stays server-side)
index.html        dashboard shell
style.css         dark UI
src/model.js      open risk/opportunity model
src/brief.js      agent brief generator
src/solana.js     Phantom connect + read-only RPC
src/app.js        UI wiring (filters, detail, brief, wallet)
data/snapshot.js  labelled demo dataset for offline judging
screenshots/      1280×800 captures
```

*Not financial advice. Risk scores are a screening aid, not a guarantee.*
