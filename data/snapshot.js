// Bundled DEMO snapshot — fictional tokens with realistic long-tail distributions,
// so the app (and judges) can run fully offline with no API key. When
// COINGECKO_API_KEY is set, the server replaces this with live CoinGecko data
// and the UI badge switches from DEMO SNAPSHOT to LIVE. Ages are relative to
// load time so the demo never goes stale.

const H = 3_600_000, D = 24 * H;
// [symbol, name, price, mcap, fdv, liquidity, vol24h, pc24h, pc1h, ageMs, buys, sells, dex]
const RAW = [
  ["MOONCAT", "Moon Cat", 0.000412, 412_000, 412_000, 86_000, 240_000, 184.2, 22.4, 26 * H, 1840, 1210, "Raydium"],
  ["SOLPUP", "Sol Pup", 0.00218, 2_180_000, 2_400_000, 410_000, 390_000, 38.6, 4.1, 41 * D, 2210, 1980, "Raydium"],
  ["ORCAI", "Orca AI", 0.084, 8_400_000, 21_000_000, 1_150_000, 720_000, 12.3, 1.2, 210 * D, 1640, 1420, "Orca"],
  ["TURBOFROG", "Turbo Frog", 0.000091, 91_000, 91_000, 14_500, 96_000, 312.0, 48.9, 7 * H, 980, 640, "PumpSwap"],
  ["DEPINX", "DePIN X", 0.412, 18_900_000, 41_000_000, 2_300_000, 980_000, -6.4, -0.8, 320 * D, 890, 1010, "Orca"],
  ["GHOSTAI", "Ghost Agent", 0.0067, 1_340_000, 6_700_000, 122_000, 310_000, 96.5, 11.7, 9 * D, 1320, 1180, "Raydium"],
  ["RUGPULL", "Totally Safe Coin", 0.000033, 33_000, 33_000, 4_200, 61_000, 540.0, 88.0, 3 * H, 720, 210, "PumpSwap"],
  ["BANANA9", "Banana Nine", 0.00154, 770_000, 770_000, 64_000, 88_000, -38.2, -9.4, 18 * D, 540, 890, "Raydium"],
  ["HELIO", "Helio Grid", 1.284, 64_000_000, 128_000_000, 5_600_000, 2_900_000, 4.8, 0.6, 540 * D, 3120, 2980, "Orca"],
  ["PIXELPEPE", "Pixel Pepe", 0.00027, 540_000, 540_000, 41_000, 175_000, 121.4, 17.2, 2.2 * D, 1105, 870, "Meteora"],
  ["VAULTY", "Vault Yield", 0.238, 11_900_000, 11_900_000, 1_840_000, 640_000, 2.1, 0.3, 280 * D, 760, 720, "Meteora"],
  ["SNAIL", "Snail Finance", 0.00088, 264_000, 880_000, 28_000, 19_000, -12.6, -1.1, 96 * D, 180, 240, "Raydium"],
  ["QUANTM", "Quantum Meme", 0.0049, 980_000, 4_900_000, 73_000, 420_000, 67.8, 28.5, 14 * H, 1490, 1330, "PumpSwap"],
  ["BRIDGEY", "Bridgey", 0.067, 6_700_000, 13_400_000, 890_000, 410_000, 8.9, 2.0, 150 * D, 980, 910, "Orca"],
  ["WIFHAT2", "Hat Two", 0.00112, 1_120_000, 1_120_000, 96_000, 260_000, -52.4, -14.8, 33 * D, 620, 1240, "Raydium"],
  ["ORBIT", "Orbit Pay", 0.512, 25_600_000, 51_200_000, 3_100_000, 1_450_000, 15.7, 1.9, 400 * D, 2010, 1840, "Meteora"],
  ["DUST", "Dust Protocol", 0.000019, 19_000, 190_000, 2_800, 8_400, 88.0, 31.0, 5 * H, 310, 150, "PumpSwap"],
  ["KELP", "Kelp DAO", 0.093, 4_650_000, 9_300_000, 520_000, 230_000, -3.8, 0.4, 190 * D, 640, 690, "Orca"],
  ["NEONCAT", "Neon Cat", 0.00064, 384_000, 384_000, 52_000, 143_000, 74.3, 6.8, 4.5 * D, 870, 760, "Meteora"],
  ["AGENTX", "Agent X", 0.021, 2_940_000, 10_500_000, 286_000, 510_000, 44.1, 5.5, 27 * D, 1580, 1390, "Raydium"],
  ["SLOWRUG", "Slow Rug", 0.00045, 135_000, 135_000, 11_000, 26_000, -61.7, -18.2, 12 * D, 240, 610, "PumpSwap"],
  ["MARINA", "Marina DEX", 0.176, 8_800_000, 17_600_000, 1_020_000, 380_000, 6.2, 0.9, 230 * D, 820, 790, "Orca"],
  ["FOMO", "FOMO Index", 0.0033, 660_000, 660_000, 47_000, 198_000, 158.9, 19.6, 31 * H, 1240, 980, "Raydium"],
  ["STABLEY", "Stable Yield", 0.998, 42_000_000, 42_000_000, 6_800_000, 1_900_000, 0.1, 0.0, 600 * D, 2400, 2350, "Meteora"],
];

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function fakeMint(seed) {
  let s = seed * 2654435761 >>> 0, out = "";
  for (let i = 0; i < 44; i++) { s = (s * 1103515245 + 12345) >>> 0; out += B58[s % 58]; }
  return out;
}

export function snapshotTokens(now = Date.now()) {
  return RAW.map((r, i) => ({
    id: "demo-" + r[0].toLowerCase(),
    symbol: r[0], name: r[1], priceUsd: r[2], marketCapUsd: r[3], fdvUsd: r[4],
    liquidityUsd: r[5], volume24hUsd: r[6], priceChange24h: r[7], priceChange1h: r[8],
    poolCreatedAt: now - r[9], buys24h: r[10], sells24h: r[11], dex: r[12],
    mint: fakeMint(i + 7), poolAddress: fakeMint(i + 101),
    spark: sparkline(r[7], i + 3),
  }));
}

function sparkline(pc24, seed) {
  let s = seed * 977 >>> 0; const pts = []; let v = 100 / (1 + pc24 / 100);
  for (let i = 0; i < 24; i++) {
    s = (s * 1103515245 + 12345) >>> 0;
    const drift = (100 - v) / (24 - i);
    v = Math.max(1, v + drift + (s % 100 / 100 - 0.5) * Math.abs(drift) * 3.2);
    pts.push(Math.round(v * 10) / 10);
  }
  pts[23] = 100; return pts;
}

// Demo wallet used for the wallet screenshot / offline judging. Fictional.
export const DEMO_WALLET = {
  address: "DemoWa11et1111111111111111111111111111111",
  sol: 4.286,
  holdings: [
    { symbol: "MOONCAT", amount: 482_000 },
    { symbol: "SOLPUP", amount: 91_500 },
    { symbol: "ORCAI", amount: 3_240 },
    { symbol: "RUGPULL", amount: 1_850_000 },
    { symbol: "HELIO", amount: 212 },
  ],
};
