// GitHub Action entry point. Zero dependencies: reads inputs from INPUT_* env vars
// and writes outputs to $GITHUB_OUTPUT, as the Actions runtime defines.
import { appendFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { verifyPayment } from "paidonchain";

const input = (name, def = "") => (process.env[`INPUT_${name.toUpperCase()}`] ?? def).trim();

function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  const v = String(value ?? "");
  if (!file) { console.log(`${name}=${v}`); return; }
  const delim = `ghadelim_${randomUUID()}`;
  appendFileSync(file, `${name}<<${delim}\n${v}\n${delim}\n`);
}

export async function run({ fetch: fetchImpl = globalThis.fetch } = {}) {
  const failIfUnpaid = input("fail-if-unpaid", "true").toLowerCase() !== "false";
  let r;
  try {
    r = await verifyPayment({
      chain: input("chain", "base").toLowerCase(),
      tx: input("tx"),
      to: input("to"),
      minAmount: input("min-amount"),
      minConfirmations: Number(input("min-confirmations", "3")) || 3,
      rpc: input("rpc") || undefined,
      fetch: fetchImpl,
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
    if (failIfUnpaid) { console.log(`::error::${msg}`); process.exitCode = 1; }
    else console.log(`::warning::${msg}`);
  }
  return r;
}

if (process.env.GITHUB_ACTIONS === "true" && !process.env.PAIDONCHAIN_ACTION_TEST) await run();
