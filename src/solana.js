// Solana integration — read-only. Phantom connect (window.solana) + public RPC.
// We never request a transaction signature; connecting only reveals the address.
const RPC = "https://api.mainnet-beta.solana.com";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

async function rpc(method, params) {
  const r = await fetch(RPC, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || "RPC error");
  return j.result;
}

export const hasPhantom = () => typeof window !== "undefined" && !!window.solana?.isPhantom;

export async function connectPhantom() {
  if (!hasPhantom()) throw new Error("Phantom not detected — install it or paste an address.");
  const resp = await window.solana.connect(); // address only, no signing
  return resp.publicKey.toString();
}

export async function inspectAddress(address) {
  const [bal, accounts] = await Promise.all([
    rpc("getBalance", [address]),
    rpc("getTokenAccountsByOwner", [address, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed" }]),
  ]);
  const holdings = (accounts?.value || [])
    .map(a => a.account.data.parsed.info)
    .filter(i => i.tokenAmount.uiAmount > 0)
    .map(i => ({ mint: i.mint, amount: i.tokenAmount.uiAmount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 40);
  return { address, sol: (bal?.value || 0) / 1e9, holdings, live: true };
}
