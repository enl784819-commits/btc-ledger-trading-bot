# STRATEGY.md — Trend-breakout bot

## The game as the bot sees it

The bot starts with 1 BTC of paper money and reads 15-minute candles for
ETH, SOL and RAY quoted in BTC. It answers each candle with hold, buy or
sell, sizing every trade as a percent of total holdings (at least 20%).
Every trade pays 0.3% and fills at the next candle's open. The score is the
final BTC times (1 − worst drawdown). Two facts drive everything below:

1. **Fees punish activity.** A round trip costs 0.6%. The house momentum
   baseline trades 440 times on the practice window and pays 0.23 BTC in
   fees alone; it finishes at 0.79 BTC. Trading often is how entries lose.
2. **Drawdown is half the score.** A 5% drawdown costs 5% of the score even
   if the account recovers. Protecting the peak matters as much as catching
   a move.

So the bot trades rarely, sizes decisively when it does, and spends most of
the window flat in BTC.

## Entry: a confirmed 24-hour breakout, nothing else

The bot buys an asset only when all of these hold at that candle's close:

- **24-hour high broken.** The close clears the highest close of the last
  96 candles (24 hours) by more than 0.2%.
- **Confirmed, not a spike.** The previous close broke its own 96-candle
  high too. A single-candle jump in chop cannot trigger an entry.
- **Momentum behind it.** The 12-candle (3-hour) return is above +0.5%.
- **Trend behind it.** The 6-candle average sits above the 24-candle
  average, so a bounce inside a downtrend does not qualify.
- **Room to trade.** Fewer than two positions are open, the modelled cash
  covers the buy, and more than 12 steps remain in the window.

The buy is **50% of total holdings**; at most two positions are ever open.
On the practice window this fires twice, both times in the final rally.

## Exit: a trailing stop and an equity guard

- **Trailing stop, 5%.** A position is sold in full when its close falls
  5% below the highest close since entry. The practice rally's pullbacks
  stayed inside 5%; tighter stops cut the ride short.
- **Equity guard, 3%.** The bot tracks its own equity peak. If equity
  falls 3% below the peak it sells everything and makes no new entries for
  16 steps (4 hours). This directly protects the drawdown term of the
  score.

A sell is always 100% of the position, which also always closes a position
that has shrunk under 20% of holdings.

## What the bot models about itself

The bot never sees its balance; it reconstructs it. It models every fill
with the replay's own integer arithmetic: a buy decided on one line fills
at the next candle's open for `floor(spend × 9970 / 10000)` worth of the
asset, a sell for `floor(value × 9970 / 10000)` in BTC. It knows what it
holds, what cash it has, and what its equity is at every line, so it never
sends a buy it cannot pay for and never sells what it does not hold.

## Why these numbers

Every parameter was swept on the practice window (Dec 1–4, 2026) and
checked on split halves and on the window run backwards in time (a
bear-market proxy: the rally becomes a decline). The chosen set is a
plateau, not a peak: moving any single number one notch leaves the
practice score unchanged, so no number is a knife-edge fit.

- The 24-hour lookback is the robustness key: shorter lookbacks fired on
  bounces inside the practice window's downtrend and lost money there; the
  24-hour high never fired once on the reversed window.
- The two-candle confirmation removes the chop losses entirely: on the
  first half of the practice window (flat chop) the bot makes no losing
  trade at all.
- 50% size with at most two positions is decisive without being
  all-in on one asset; a single false breakout can cost at most about
  2.5% of equity before the stop fires.

## Practice-window results (official local grader)

| entry | score (BTC) | final BTC | worst drawdown | trades |
| --- | --- | --- | --- | --- |
| this bot | **1.0352** | 1.0572 | 2.08% | 2 |
| hold (never trades) | 1.0000 | 1.0000 | 0% | 0 (no prize) |
| momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |

The bot also scores 1.0000 with zero trades on the time-reversed window,
i.e. it stays flat instead of buying into a decline. Practice scores do
not count toward the places; the final window (Dec 11–14) is different
data. The design bets on structure — rare confirmed breakouts, a wide
trailing stop, a hard equity guard — rather than on the practice window's
particular rally repeating.
