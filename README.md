[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/enl784819-commits/btc-ledger-trading-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/enl784819-commits/btc-ledger-trading-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

# BTC Ledger trading bot

Entry for the [BTC Ledger: Trade 3 Assets, Keep the Most BTC bounty on make.fun](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).

A trend-breakout bot for the make.fun bounty **BTC Ledger: Trade 3 Assets,
Keep the Most BTC** (`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`).
It starts with 1 BTC of paper money, trades ETH, SOL and RAY against BTC on
15-minute candles, pays a 0.3% fee per trade, and is scored on the BTC it
finishes with times (1 − worst drawdown). See `STRATEGY.md` for the full
reasoning.

## Files

- `main.ts` — entry point: reads candle lines on stdin, writes one decision
  per line on stdout, exits when stdin ends. Runs on Node 22.18+ (the
  grader runs Node 22.23.4).
- `strategy.mjs` — the decision logic: confirmed 24-hour breakout entries,
  50% of holdings per entry, at most two positions, 5% trailing stop, 3%
  equity guard. Pure and deterministic: no randomness, no clock, no
  network, no files.
- `STRATEGY.md` — how the bot decides, and why.
- `LICENSE` — MIT.

## Run it

```sh
# Feed it candles as JSON lines (one per asset per step, ETH, SOL, RAY):
node main.ts < candles.jsonl
```

Each input line is
`{"asset":"ETH","t":<close ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}`
with prices as decimal integer strings in pBTC per whole unit. Each output
line is `{"action":"hold"}` or `{"action":"buy","pct":N}` /
`{"action":"sell","pct":N}` with N a whole number from 20 to 100.

## Grade it locally

From the unpacked kit directory:

```sh
node cli/makefun.mjs grade-local --kit . --bot <path-to-this-directory> --driver process
```

## Practice-window result (Dec 1–4, 2026, official local grader)

| entry | score | final BTC | worst drawdown | trades |
| --- | --- | --- | --- | --- |
| this bot | **1.0352 BTC** | 1.0572 | 2.08% | 2 |
| hold baseline | 1.0000 BTC | 1.0000 | 0% | 0 (no prize) |
| momentum baseline | 0.6209 BTC | 0.7880 | 21.20% | 440 |

The bot also scores 1.0000 with zero trades on the practice window run
backwards in time (a bear-market proxy): it stays flat instead of buying
into a decline. Practice scores do not count toward the places.
