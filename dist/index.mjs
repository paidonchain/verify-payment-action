// src/main.mjs
import { appendFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// node_modules/paidonchain/src/index.js
var TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
var CHAINS = {
  base: { id: 8453, name: "Base", rpc: "https://mainnet.base.org", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", explorer: "https://basescan.org/tx/" },
  arbitrum: { id: 42161, name: "Arbitrum", rpc: "https://arb1.arbitrum.io/rpc", usdc: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", explorer: "https://arbiscan.io/tx/" }
};
var ADDR = /^0x[0-9a-fA-F]{40}$/;
var TXH = /^0x[0-9a-fA-F]{64}$/;
var pad = (a) => "0x" + a.toLowerCase().slice(2).padStart(64, "0");
function toUnits(amount, decimals = 6) {
  const s = String(amount).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new PaidOnChainError("BAD_AMOUNT", `Invalid amount: ${amount}`);
  const [w, f = ""] = s.split(".");
  if (f.length > decimals) throw new PaidOnChainError("BAD_AMOUNT", `Too many decimals (max ${decimals})`);
  return BigInt(w + f.padEnd(decimals, "0"));
}
var PaidOnChainError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
};
async function rpcCall(url, method, params, fetchImpl) {
  const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!r.ok) throw new PaidOnChainError("RPC_HTTP", `RPC HTTP ${r.status}`);
  const j = await r.json();
  if (j.error) throw new PaidOnChainError("RPC_ERROR", j.error.message || "RPC error");
  return j.result;
}
async function verifyPayment({ chain = "base", tx, to, minAmount, minConfirmations = 3, token, rpc, fetch: fetchImpl = globalThis.fetch }) {
  const c = CHAINS[chain];
  if (!c && !(rpc && token)) throw new PaidOnChainError("BAD_CHAIN", `Unknown chain "${chain}". Pass rpc + token for custom chains.`);
  if (!TXH.test(String(tx || ""))) throw new PaidOnChainError("BAD_TX", "tx must be 0x + 64 hex characters");
  if (!ADDR.test(String(to || ""))) throw new PaidOnChainError("BAD_TO", "to must be a 0x address");
  const want = toUnits(minAmount);
  const url = rpc || c.rpc, tokenAddr = (token || c.usdc).toLowerCase();
  const rc = await rpcCall(url, "eth_getTransactionReceipt", [tx], fetchImpl);
  if (!rc) return { ok: false, code: "NOT_FOUND", reason: "Transaction not found (yet). Retry in a few seconds." };
  if (rc.status !== "0x1") return { ok: false, code: "FAILED_TX", reason: "Transaction reverted on-chain." };
  const head = BigInt(await rpcCall(url, "eth_blockNumber", [], fetchImpl));
  const confirmations = Number(head - BigInt(rc.blockNumber) + 1n);
  if (confirmations < minConfirmations) return { ok: false, code: "PENDING", reason: `${confirmations}/${minConfirmations} confirmations`, confirmations };
  const toTopic = pad(to);
  let paid = 0n, from = null;
  for (const l of rc.logs || []) {
    if (String(l.address).toLowerCase() !== tokenAddr) continue;
    if (l.topics?.[0] !== TRANSFER_TOPIC || l.topics.length < 3) continue;
    if (String(l.topics[2]).toLowerCase() !== toTopic) continue;
    paid += BigInt(l.data);
    from = from || "0x" + String(l.topics[1]).slice(26);
  }
  if (paid === 0n) return { ok: false, code: "NO_TRANSFER", reason: "No matching token transfer to the recipient in this transaction." };
  if (paid < want) return { ok: false, code: "UNDERPAID", reason: `Paid ${fmt(paid)}, expected ${fmt(want)}`, paid: fmt(paid) };
  return { ok: true, paid: fmt(paid), confirmations, from, blockNumber: Number(BigInt(rc.blockNumber)) };
}
var fmt = (u) => {
  const s = u.toString().padStart(7, "0");
  return (s.slice(0, -6) + "." + s.slice(-6)).replace(/\.?0+$/, "") || "0";
};

// src/main.mjs
var input = (name, def = "") => (process.env[`INPUT_${name.toUpperCase()}`] ?? def).trim();
function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  const v = String(value ?? "");
  if (!file) {
    console.log(`${name}=${v}`);
    return;
  }
  const delim = `ghadelim_${randomUUID()}`;
  appendFileSync(file, `${name}<<${delim}
${v}
${delim}
`);
}
async function run({ fetch: fetchImpl = globalThis.fetch } = {}) {
  const failIfUnpaid = input("fail-if-unpaid", "true").toLowerCase() !== "false";
  let r;
  try {
    r = await verifyPayment({
      chain: input("chain", "base").toLowerCase(),
      tx: input("tx"),
      to: input("to"),
      minAmount: input("min-amount"),
      minConfirmations: Number(input("min-confirmations", "3")) || 3,
      rpc: input("rpc") || void 0,
      fetch: fetchImpl
    });
  } catch (e) {
    r = { ok: false, code: e.code || "ERROR", reason: e.message };
  }
  setOutput("ok", r.ok ? "true" : "false");
  setOutput("code", r.ok ? "" : r.code);
  setOutput("paid", r.paid ?? "");
  setOutput("from", r.from ?? "");
  setOutput("confirmations", r.confirmations ?? "");
  setOutput("reason", r.reason ?? "");
  if (r.ok) console.log(`Verified: ${r.paid} USDC from ${r.from} (${r.confirmations} confirmations).`);
  else {
    const msg = `Payment not verified (${r.code}): ${r.reason}`;
    if (failIfUnpaid) {
      console.log(`::error::${msg}`);
      process.exitCode = 1;
    } else console.log(`::warning::${msg}`);
  }
  return r;
}
if (process.env.GITHUB_ACTIONS === "true" && !process.env.PAIDONCHAIN_ACTION_TEST) await run();
export {
  run
};
