import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.PAIDONCHAIN_ACTION_TEST = "1";
const { run } = await import("../dist/index.mjs"); // test the bundled artifact the Action actually runs

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TO = "0x000000000000000000000000000000000000bEEF", TX = "0x" + "1".repeat(64);
const pad = a => "0x" + a.toLowerCase().slice(2).padStart(64, "0");
const chain = ({ units, token = USDC, block = 100, head = 110 }) => async (_u, init) => {
  const { method } = JSON.parse(init.body);
  const result = method === "eth_blockNumber" ? "0x" + head.toString(16)
    : { status: "0x1", blockNumber: "0x" + block.toString(16), logs: [{ address: token, topics: [TOPIC, pad("0x" + "ab".repeat(20)), pad(TO)], data: "0x" + BigInt(units).toString(16) }] };
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
};
let out;
const outputs = () => Object.fromEntries([...readFileSync(out, "utf8").matchAll(/^(\w+)<<(\S+)\n([\s\S]*?)\n\2$/gm)].map(m => [m[1], m[3]]));
beforeEach(() => {
  out = join(mkdtempSync(join(tmpdir(), "act-")), "out"); writeFileSync(out, "");
  Object.assign(process.env, { GITHUB_OUTPUT: out, INPUT_TX: TX, INPUT_TO: TO, "INPUT_MIN-AMOUNT": "5", INPUT_CHAIN: "base", "INPUT_MIN-CONFIRMATIONS": "3", INPUT_RPC: "", "INPUT_FAIL-IF-UNPAID": "true" });
  process.exitCode = 0;
});

test("verified payment -> ok=true, paid, step succeeds", async () => {
  await run({ fetch: chain({ units: 5_000_000 }) });
  const o = outputs(); assert.equal(o.ok, "true"); assert.equal(o.paid, "5"); assert.equal(process.exitCode, 0);
});
test("underpaid -> ok=false, code UNDERPAID, step fails", async () => {
  await run({ fetch: chain({ units: 1_000_000 }) });
  const o = outputs(); assert.equal(o.ok, "false"); assert.equal(o.code, "UNDERPAID"); assert.equal(process.exitCode, 1); process.exitCode = 0;
});
test("fake token named USDC -> NO_TRANSFER", async () => {
  await run({ fetch: chain({ units: 5_000_000, token: "0x" + "9".repeat(40) }) });
  assert.equal(outputs().code, "NO_TRANSFER"); process.exitCode = 0;
});
test("fail-if-unpaid=false -> outputs set, step does not fail", async () => {
  process.env["INPUT_FAIL-IF-UNPAID"] = "false";
  await run({ fetch: chain({ units: 5_000_000, block: 110, head: 110 }) });
  assert.equal(outputs().code, "PENDING"); assert.equal(process.exitCode, 0);
});
test("malformed tx (e.g. injection attempt) -> BAD_TX, no RPC call", async () => {
  process.env.INPUT_TX = "0x1; rm -rf /"; let called = false;
  await run({ fetch: async () => { called = true; } });
  assert.equal(outputs().code, "BAD_TX"); assert.equal(called, false); process.exitCode = 0;
});
