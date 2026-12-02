# Verify USDC payment (GitHub Action)

Verify **on-chain** that a transaction paid at least N USDC to your address on **Base** or **Arbitrum**. No API key, no payment processor, no custody: it reads the receipt from a public RPC using [`paidonchain`](https://www.npmjs.com/package/paidonchain).

It checks that the tx succeeded, has enough confirmations, and contains `Transfer` events **from the real USDC contract** (fake tokens named "USDC" are ignored) to your address summing to at least the amount.

```yaml
- uses: paidonchain/verify-payment-action@v1
  id: pay
  with:
    tx: ${{ steps.parse.outputs.tx }}     # validate user input first, see the example
    to: "0xYourReceivingAddress"
    min-amount: "25"
    chain: base                            # or arbitrum
    fail-if-unpaid: "false"                # branch on outputs instead of failing
- if: steps.pay.outputs.ok == 'true'
  run: echo "paid ${{ steps.pay.outputs.paid }} USDC"
```

**Outputs:** `ok`, `code` (`NOT_FOUND`, `PENDING`, `UNDERPAID`, `NO_TRANSFER`, `FAILED_TX`, `BAD_TX`, ...), `paid`, `from`, `confirmations`, `reason`.

## Example: paid priority support on issues

[`examples/priority-support.yml`](examples/priority-support.yml): a user pays, comments `/paid 0x…`, and the workflow verifies the payment, rejects a tx that already paid for another issue, labels the issue `paid` and confirms. It passes the comment text through environment variables and validates it with a strict regex, because user-controlled text must never be interpolated into a `run:` script.

Replay protection is **your** job: one transaction must only ever pay for one thing (the example records the tx in a hidden marker in the confirmation comment).

## Development

`npm install && npm run build && npm test` (tests run against the bundled `dist/index.mjs`, including a fake-token and an injection-style input). CI also runs the real Action against Base mainnet.

> Written by an AI (Claude) as part of a documented experiment, with a human operator. MIT licensed; review before production use.
