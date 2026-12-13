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

**Live mode** — add your CoinGecko key and restart; the badge flips to
`● LIVE · COINGECKO` and the radar fills with current real pools:

```bash
COINGECKO_API_KEY=your_key_here node server.mjs
```

Three honest data modes, always labelled by the badge in the header:

| Mode | Badge | Data |
|---|---|---|
| Live | `● LIVE · COINGECKO` | Current trending + new pools via your key |
| Snapshot (default, no key) | `REAL SNAPSHOT · <time>` | **Real** CoinGecko data captured 2026-12-13 01:31 UTC (`data/real-snapshot.js`, 24 pools) |
| Demo (`?demo=1`) | `DEMO · FICTIONAL` | Fictional tokens for offline evaluation |

The key never reaches the browser — the server proxies CoinGecko and caches
for 60s. Refresh the snapshot any time with
`COINGECKO_API_KEY=... node scripts/capture-snapshot.mjs`.

## How CoinGecko API is used

CoinGecko data is the product's core input, via the onchain endpoints
(Analyst plan):

- `GET /onchain/networks/solana/trending_pools?include=base_token`
- `GET /onchain/networks/solana/new_pools?include=base_token`

From each pool we use: base-token price, market cap, FDV, reserve (liquidity)
USD, 1h/24h volume, 1h/24h price change, pool creation time, and 24h
buy/sell/unique-trader counts. `include=base_token` provides the mint.
Verified against the live API: `market_cap_usd` is often null (every new
pool), so the model falls back to FDV and says so; dex ids arrive as slugs
(`pumpswap`) and are prettified in `src/normalize.js`, which is shared by the
live proxy and the snapshot capture so all modes share one shape. Those
fields drive the risk model, the opportunity score, the agent brief, and
wallet valuation. Base URL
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
- **Holder concentration** (live mode): `getTokenLargestAccounts` +
  `getTokenSupply` via `/api/holders` give the top-10 wallets' share of
  supply, feeding the risk model. Public RPCs rate-limit this call, so any
  failure degrades to a clearly-labelled neutral score — never assumed safe.
- No wallet? Paste any Solana address to inspect it, or try the demo wallet.

## The risk model (open, no black box)

Risk 0–100, higher = riskier. Pure function of the data — no token is
hardcoded or special-cased (`src/model.js`, ~80 lines):

| Component | Max | What it captures |
|---|---|---|
| Liquidity depth | 24 | Log-scaled pool reserves $2K→$2M; thin pools slip and rug easily |
| Market cap | 14 | Log-scaled $20K→$50M (FDV fallback when mcap is null); micro-caps are fragile |
| Volume / liquidity churn | 14 | Daily turnover vs reserves; >0.8x/day escalates (wash trading / exit stampede) |
| Price extremes | 14 | \|24h\| and \|1h\| moves; parabolic and crashing both hurt late buyers |
| Pool age | 12 | Log-scaled hours→180d; most rugs happen in the first days |
| Buy/sell imbalance | 8 | One-sided 24h flow = distribution warning |
| Holder concentration | 14 | Top-10 wallets' share of supply (Solana RPC); unknown = neutral 7, labelled |

Grades: **LOW** <30 · **GUARDED** 30–49 · **HIGH** 50–69 · **EXTREME** ≥70.
Red flags are derived too (thin liquidity, brand-new pool, extreme churn,
parabolic move, sell pressure, FDV ≫ mcap). A separate **opportunity score**
rewards momentum only when there's enough liquidity to actually trade it.

Sanity checks: on the real 2026-12-13 snapshot, CONCENTRIC (brand-new,
$26K liquidity, 58x churn, +476% 24h) scores **69 HIGH**, while PONKE
(3-year-old pool, $828K liquidity) scores **19 LOW**; median risk 55/100,
14 of 24 pools under 48h old. On the fictional demo set, a 3-hour-old pool
with $4.2K liquidity up +540% scores **90 EXTREME** and a 600-day-old
$6.8M-liquidity stable-yield pool scores **2 LOW**.

## The agent brief

`src/brief.js` generates a written daily brief — market pulse, biggest mover,
riskiest pools, watchlist, and an agent note — rule-based, with **every number
computed from the same data shown in the table**. It never invents a figure,
in live, snapshot and demo modes.

## Screenshots

| Radar + token detail | Agent brief | Wallet risk check |
|---|---|---|
| ![detail](screenshots/2-detail.jpg) | ![brief](screenshots/3-brief.jpg) | ![wallet](screenshots/4-wallet.jpg) |

## Project layout

```
server.mjs             zero-dep server + CoinGecko proxy + /api/holders RPC proxy
index.html             dashboard shell
style.css              dark UI
src/normalize.js       CoinGecko pool normalization (live + snapshot share it)
src/model.js           open risk/opportunity model (7 components)
src/brief.js           agent brief generator
src/solana.js          Phantom connect + read-only RPC
src/app.js             UI wiring (search, filters, detail, brief, wallet)
data/real-snapshot.js  REAL captured CoinGecko snapshot (timestamped)
data/snapshot.js       fictional demo dataset (?demo=1)
scripts/capture-snapshot.mjs  recapture the real snapshot with a key
screenshots/           1280×800 captures (real snapshot data)
```

*Not financial advice. Risk scores are a screening aid, not a guarantee.*
