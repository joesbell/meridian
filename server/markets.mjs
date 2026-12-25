import { MARKET_RANGES, QUOTE_INTERVAL } from "../shared/market-ranges.js";
import { indexQuotes, numeric } from "./market-sources.mjs";
import { loadHistory } from "./market-history.mjs";
import { loadConstituents } from "./constituents.mjs";
import { INSTRUMENTS } from "../shared/markets.js";

const QUOTE_URL = "https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2" +
  "&fields=f2,f3,f4,f12,f13,f14,f15,f16,f17,f18,f124&secids=" + [...INSTRUMENTS.keys()].join(",");
const STALE_LIMIT_MS = 5 * 60_000;

// 缓存键来自固定数据源、品种和周期，不使用任意用户输入。
const cache = new Map();
const pending = new Map();
const retryAfter = new Map();

function fallback(entry) {
  if (entry && !Array.isArray(entry.value) && Date.now() - entry.at < STALE_LIMIT_MS) {
    return { ...entry.value, stale: true };
  }
  throw new Error("Market data unavailable");
}

async function cached(key, ttl, load) {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.at < ttl) return entry.value;
  if (pending.has(key)) return pending.get(key);
  if (Date.now() < retryAfter.get(key)) return fallback(entry);

  const request = load().then((value) => {
    retryAfter.delete(key);
    cache.set(key, { at: Date.now(), value });
    return value;
  }).catch(() => {
    // 短时断连时对同一品种退避，旧数据只在有效时间内明确标记后返回。
    retryAfter.set(key, Date.now() + 10_000);
    return fallback(entry);
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

async function readMarketData(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: "error" });
  if (!response.ok) throw new Error("Market request failed");
  const { rc, data } = await response.json();
  if (rc !== 0 || !data) throw new Error("Invalid market response");
  return data;
}

function quote(row) {
  const id = `${row?.f13}.${row?.f12}`;
  const price = numeric(row?.f2);
  if (!INSTRUMENTS.has(id) || !(price > 0)) return null;
  const time = numeric(row.f124);
  return {
    id,
    source: "东方财富",
    price,
    change: numeric(row.f4),
    percent: numeric(row.f3),
    high: numeric(row.f15),
    low: numeric(row.f16),
    open: numeric(row.f17),
    previous: numeric(row.f18),
    time: time > 0 && time < 1e11 ? new Date(time * 1000).toISOString() : null,
  };
}

export function mergeQuotes(sources) {
  const groups = new Map();
  for (const quote of sources.flat()) {
    if (!groups.has(quote.id)) groups.set(quote.id, []);
    groups.get(quote.id).push(quote);
  }
  const result = [];
  for (const [id, rows] of groups) {
    // 只切换完整报价。避免把不同时间、不同期货连续序列的价格和基准拼在一起。
    const latest = Math.max(...rows.map(q => Date.parse(q.time) || 0));
    const preferred = rows.find(q => q.source === "新浪财经" && Date.parse(q.time) >= latest - 60_000);
    const selected = preferred || rows.find(q => Date.parse(q.time) === latest) || rows[0];
    const comparisons = rows.map(({ source, time, price, previous, percent }) =>
      ({ source, time, price, previous, percent }));
    result.push({ ...selected, id, comparisons });
  }
  return result;
}

export function getMarketQuotes() {
  return cached("quotes", QUOTE_INTERVAL - 1000, async () => {
    const batches = await Promise.allSettled([
      indexQuotes(true),
      cached("tencent", 28_000, () => indexQuotes(false)),
      cached("eastmoney", 28_000, async () => {
        const { diff } = await readMarketData(QUOTE_URL);
        const rows = diff.map(quote).filter(Boolean);
        if (!rows.length) throw new Error("No quotes");
        return rows;
      }),
    ]);
    const quotes = mergeQuotes(batches.filter(r => r.status === "fulfilled").map(r => r.value));
    if (!quotes.length) throw new Error("No quotes");
    return { fetchedAt: new Date(Date.now()).toISOString(), stale: false, quotes };
  });
}

export async function getMarketHistory(id, range) {
  if (!INSTRUMENTS.has(id) || !MARKET_RANGES.has(range)) {
    throw Object.assign(new Error("Unsupported market or range"), { code: "BAD_MARKET" });
  }
  const ttl = range === "day" ? 55_000 : 300_000;
  return cached(id + ":" + range, ttl, () => loadHistory(id, range));
}

export async function getMarketConstituents(id) {
  const item = INSTRUMENTS.get(id);
  if (!item) throw Object.assign(new Error("Unknown instrument"), { code: "BAD_MARKET" });
  const spot = item.spot || id;
  return cached("members:" + spot, 28_000, () => loadConstituents(spot));
}
