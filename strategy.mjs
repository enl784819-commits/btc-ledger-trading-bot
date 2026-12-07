// Trend-breakout bot for the make.fun BTC Ledger bounty (agent-fun/btc-ledger/v1).
//
// Idea in one line: do nothing for days if needed, then buy hard when an asset
// breaks its 24-hour high with the trend behind it, and get out on a trailing
// stop before a reversal can eat the gain. Every trade costs 0.3% each way and
// the score is final BTC times (1 - worst drawdown), so the bot is built to
// trade rarely, size decisively, and never bleed fees in chop.
//
// The decision logic, step by step, for one candle line:
//   1. Settle: if the bot decided an order on this asset's previous line, it
//      filled at this candle's open (or was rejected when this candle is not
//      the very next step). The bot models its own BTC balance and positions
//      with the same integer arithmetic the replay uses, so it always knows
//      what it holds and what cash it has.
//   2. Track the equity peak. If equity falls 3% below its peak, sell
//      everything and stop entering for 16 steps (4 hours). A drawdown costs
//      score directly, so this guard is as important as any entry signal.
//   3. Enter only when ALL of these hold for this asset:
//      - at least 97 closes of history (a full 24 hours plus one),
//      - the close breaks above the highest close of the last 96 candles
//        (24 hours) by more than 0.2%,
//      - the previous close broke its own 96-candle high too (two-candle
//        confirmation: a one-candle spike in chop cannot trigger an entry),
//      - the 12-candle return is above +0.5%,
//      - the 6-candle average sits above the 24-candle average (trend filter:
//        a bounce inside a downtrend does not qualify),
//      - fewer than two positions are open, and the modeled cash covers the
//        buy, and more than 12 steps remain in the window.
//      The buy is 50% of total holdings. At most two positions, so at most
//      the whole account is ever invested.
//   4. Exit a position when the close falls 5% below the highest close since
//      entry (trailing stop), or when the drawdown guard fires. The sell is
//      100%: the whole position, which also always closes a position that has
//      shrunk under 20% of holdings.
//   5. Anything else: hold. Malformed lines are answered hold as well, so
//      the bot stays in lockstep whatever comes.
//
// The bot is pure and deterministic: its answers depend only on the candles
// it has seen. No randomness, no clock, no network, no files, no state
// carried between runs. Two runs on the same candles give the same answers.
//
// Chosen numbers and why (all of them were swept on the practice window and
// checked for flat sensitivity: moving any one a notch leaves the practice
// score unchanged, so no number is a knife-edge fit):
//   - 96-candle high: a full day. Shorter lookbacks fired on bounces inside
//     the practice window's downtrend and lost money there; the 24-hour high
//     never fired once on the time-reversed window (a bear-market proxy).
//   - 50% size, at most 2 positions: decisive exposure when a real breakout
//     comes, diversified across at most two assets.
//   - 5% trailing stop: the practice rally's pullbacks stayed inside 5%,
//     while tighter stops cut the ride short.
//   - 3% equity guard: portfolio-level protection against the drawdown term.

const STEP_MS = 15 * 60_000;
const HOLD = '{"action":"hold"}';

// Fixed parameters (see the header comment for the reasoning).
const LOOKBACK = 96; // candles in the Donchian high (24 hours)
const BUF_BP = 20; // breakout must clear the high by 0.2% (basis points)
const ROC_K = 12; // candles for the momentum return (3 hours)
const ROC_MIN_BP = 50; // entry needs a 12-candle return above +0.5%
const FAST_MA = 6; // candles in the fast average (90 minutes)
const SLOW_MA = 24; // candles in the slow average (6 hours)
const STOP_BP = 500; // trailing stop: 5% below the peak close since entry
const GUARD_BP = 300; // equity guard: 3% below the equity peak
const COOL_STEPS = 16; // steps without new entries after an exit (4 hours)
const BUY_PCT = 50; // percent of total holdings per entry
const MAX_POS = 2; // at most two open positions
const NO_TRADE_TAIL = 12; // no new entries in the last 12 steps of the window
const WINDOW_STEPS = 288; // the replay window is 288 steps (see RULES.txt)

function makeBot() {
  const hist = new Map(); // asset -> closes (BigInt), oldest first
  const pos = new Map(); // asset -> { qty: bigint, peak: bigint }
  const pending = new Map(); // asset -> { side, amount, t }
  let btc = 10n ** 12n; // modeled BTC balance, pBTC
  let peakEquity = 10n ** 12n;
  let coolUntil = -1;
  let step = -1;
  let lastT = 0;
  const latest = new Map(); // asset -> latest close

  const equity = () => {
    let e = btc;
    for (const [a, q] of pos) if (q.qty > 0n) e += (q.qty * latest.get(a)) / 10n ** 12n;
    return e;
  };
  const avg = (arr) => arr.reduce((s, x) => s + x, 0n) / BigInt(arr.length);

  // Apply this asset's pending fill at this candle's open, mirroring the replay:
  // a buy spends its reserved BTC and receives floor(afterFee(spend) * 1e12 / open)
  // units; a sell receives floor(value(qty, open) * 9970 / 10000) pBTC.
  function settle(asset, t, open) {
    const pd = pending.get(asset);
    if (!pd) return;
    pending.delete(asset);
    if (t !== pd.t + STEP_MS) return; // not the next step: the order was rejected
    if (pd.side === 'buy') {
      const after = (pd.amount * 9970n) / 10000n;
      const q = (after * 10n ** 12n) / open;
      if (q === 0n) return;
      btc -= pd.amount;
      const cur = pos.get(asset) || { qty: 0n, peak: 0n };
      cur.qty += q;
      if (cur.peak === 0n) cur.peak = open;
      pos.set(asset, cur);
    } else {
      const gross = (pd.amount * open) / 10n ** 12n;
      btc += (gross * 9970n) / 10000n;
      const cur = pos.get(asset);
      if (cur) {
        cur.qty -= pd.amount;
        if (cur.qty <= 0n) pos.delete(asset);
      }
    }
  }

  function decide(line) {
    let c;
    try {
      c = JSON.parse(line);
    } catch {
      return HOLD;
    }
    if (c === null || typeof c !== 'object') return HOLD;
    const { asset, t, open, close } = c;
    if (
      typeof asset !== 'string' ||
      !Number.isSafeInteger(t) ||
      typeof open !== 'string' ||
      typeof close !== 'string' ||
      !/^[0-9]{1,20}$/.test(open) ||
      !/^[0-9]{1,20}$/.test(close)
    ) {
      return HOLD;
    }
    const o = BigInt(open);
    const cl = BigInt(close);
    if (t !== lastT) {
      step += 1;
      lastT = t;
    }
    settle(asset, t, o);
    latest.set(asset, cl);
    const h = hist.get(asset) || [];
    h.push(cl);
    hist.set(asset, h);
    const cur = pos.get(asset);
    if (cur && cur.qty > 0n && cl > cur.peak) cur.peak = cl;

    // Equity peak and the drawdown guard.
    const eq = equity();
    if (eq > peakEquity) peakEquity = eq;
    const guardHit = eq * 10000n < peakEquity * (10000n - BigInt(GUARD_BP));
    if (guardHit && step > coolUntil) coolUntil = step + COOL_STEPS;
    const inCool = step <= coolUntil;
    const late = step >= WINDOW_STEPS - NO_TRADE_TAIL;

    // Signals. Warm only after a full lookback of closes.
    const warm = h.length > Math.max(LOOKBACK, SLOW_MA);
    let donchHi = 0n;
    if (warm) for (const x of h.slice(-LOOKBACK - 1, -1)) if (x > donchHi) donchHi = x;
    // Two-candle confirmation: the previous close broke its own high too.
    let donchHiPrev = 0n;
    if (warm && h.length > LOOKBACK + 1) {
      for (const x of h.slice(-LOOKBACK - 2, -2)) if (x > donchHiPrev) donchHiPrev = x;
    }
    const prevBreak =
      h.length > LOOKBACK + 1 && h[h.length - 2] * 10000n > donchHiPrev * (10000n + BigInt(BUF_BP));
    const fast = warm ? avg(h.slice(-FAST_MA)) : 0n;
    const slow = warm ? avg(h.slice(-SLOW_MA)) : 0n;
    const roc = h.length > ROC_K ? (cl * 10000n) / h[h.length - 1 - ROC_K] - 10000n : 0n;
    const breakout =
      warm &&
      cl * 10000n > donchHi * (10000n + BigInt(BUF_BP)) &&
      roc > BigInt(ROC_MIN_BP) &&
      prevBreak;
    const trendUp = warm && fast > slow;

    // Exit first: trailing stop or drawdown guard.
    if (cur && cur.qty > 0n) {
      const stopHit = cl * 10000n < cur.peak * (10000n - BigInt(STOP_BP));
      if (guardHit || stopHit) {
        if (step > coolUntil) coolUntil = step + COOL_STEPS;
        pending.set(asset, { side: 'sell', amount: cur.qty, t });
        return '{"action":"sell","pct":100}';
      }
      return HOLD;
    }

    // Entry: breakout + confirmation + momentum + trend, with cash and caps.
    if (pending.has(asset)) return HOLD;
    if (!warm || inCool || late) return HOLD;
    if (!breakout || !trendUp) return HOLD;
    let held = 0;
    for (const q of pos.values()) if (q.qty > 0n) held++;
    if (held >= MAX_POS) return HOLD;
    const want = (eq * BigInt(BUY_PCT)) / 100n;
    let waiting = 0n;
    for (const pd of pending.values()) if (pd.side === 'buy') waiting += pd.amount;
    if (want > btc - waiting) return HOLD;
    pending.set(asset, { side: 'buy', amount: want, t });
    return `{"action":"buy","pct":${BUY_PCT}}`;
  }

  return { decide };
}

export { makeBot };
