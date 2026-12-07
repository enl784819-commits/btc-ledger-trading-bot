// Entry point for the make.fun BTC Ledger bounty (agent-fun/btc-ledger/v1).
//
// The replay sends one JSON candle line per 15-minute step on stdin, in the
// order ETH, SOL, RAY, and waits for exactly one JSON decision per line on
// stdout before sending the next: {"action":"hold"}, {"action":"buy","pct":N}
// or {"action":"sell","pct":N}, N a whole number from 20 to 100. Nothing else
// is sent either way: no greeting, no balance, no closing message. After the
// last line stdin closes and this program exits.
//
// All the trading logic lives in ./strategy.mjs; this file only owns the
// stream: split stdin on "\n" alone, answer every line in lockstep (waiting
// for the pipe to take each answer before reading on), and exit when the
// input ends. A line it cannot read is answered hold, so it stays in
// lockstep whatever comes. It writes nothing to stderr and nothing but one
// decision line per input line to stdout.
//
// Runs on Node 22.18 or later, which runs this TypeScript as it is (the
// grader runs Node 22.23.4). One file plus ./strategy.mjs, no imports beyond
// it, no network, no files, no environment read at all.

import { makeBot } from './strategy.mjs';

const bot = makeBot();

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r"
 * stays inside its line (the replay never sends one), an empty line is a
 * line, and a last line with no newline is yielded too. Each is answered
 * before the next is read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out
  // per line in, in lockstep.
  if (!process.stdout.write(`${bot.decide(line)}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
