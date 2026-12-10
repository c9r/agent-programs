import type { Usage } from './types.ts';

/**
 * Notional USD per million tokens, from Anthropic's published API prices.
 * Budgets are priced as if the usage were billed, though it runs on the owner's
 * subscription and nothing is charged.
 */
interface Price { input: number; output: number; cacheRead: number }

const PRICES: Array<[RegExp, Price]> = [
  [/fable|mythos/, { input: 8, output: 40, cacheRead: 0.2 }],
  [/opus/, { input: 4, output: 20, cacheRead: 0.2 }],
  [/sonnet/, { input: 2, output: 10, cacheRead: 0.1 }],
  [/haiku/, { input: 0.1, output: 0.5, cacheRead: 0.01 }],
];

/**
 * Haiku 5.5 costs five times as much once a prompt passes 100K tokens. The
 * published price gives input and output there; cache reads are taken at the
 * same multiple.
 */
const HAIKU_LONG: Price = { input: 0.5, output: 2.5, cacheRead: 0.05 };
const HAIKU_LONG_AFTER = 100_000;

/** A model the table doesn't know is priced as the dearest it does, so naming one never saves budget. */
const FALLBACK: Price = { input: 8, output: 40, cacheRead: 0.2 };

export function priceOf(model: string): Price {
  return PRICES.find(([re]) => re.test(model))?.[1] ?? FALLBACK;
}

/** The notional cost of one model request. Cache writes are 1.25× input for five minutes, 2× for an hour. */
export function costOf(u: Usage): number {
  const prompt = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens;
  const p = /haiku/.test(u.model) && prompt > HAIKU_LONG_AFTER ? HAIKU_LONG : priceOf(u.model);
  const write1h = u.ephemeral_1h_input_tokens ?? 0;
  const write5m = u.cache_creation_input_tokens - write1h;
  const micro =
    u.input_tokens * p.input +
    u.output_tokens * p.output +
    u.cache_read_input_tokens * p.cacheRead +
    write5m * p.input * 1.25 +
    write1h * p.input * 2;
  return micro / 1e6;
}
