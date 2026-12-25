import assert from "node:assert/strict";
import test from "node:test";
import { getMarketHistory, getMarketQuotes } from "../server/markets.mjs";

const response = (data) => Response.json({ rc: 0, data });

test("行情批量请求合并并短暂缓存，缺失字段与零涨跌分开处理", async (t) => {
  let now = Date.parse("2026-02-10T06:00:00Z");
  t.mock.method(Date, "now", () => now);
  const fetch = t.mock.method(globalThis, "fetch", async () => response({ diff: [
    { f13: 1, f12: "000001", f2: "3010.5", f4: -2, f3: -0.07, f124: now / 1000,
      f15: 3020, f16: 3000, f17: 3012, f18: 3012.5 },
    { f13: 103, f12: "NQ00Y", f2: 20000, f3: 0, f4: 0, f15: "-", f16: "", f17: null },
    { f13: 0, f12: "399001", f2: "-" },
    { f13: 100, f12: "OTHER", f2: 5000 },
    null,
  ] }));
  const [result, concurrent] = await Promise.all([getMarketQuotes(), getMarketQuotes()]);
  assert.deepEqual(result, concurrent);
  assert.deepEqual(await getMarketQuotes(), result);
  assert.equal(fetch.mock.callCount(), 3);
  const [url, options] = fetch.mock.calls.find(call => call.arguments[0].includes("ulist.np")).arguments;
  assert.ok(options.signal instanceof AbortSignal);
  const ids = new URL(url).searchParams.get("secids").split(",");
  assert.equal(new Set(ids).size, 24);
  for (const id of ["1.000001", "0.399001", "100.SPX", "103.ES00Y", "103.NQ00Y", "103.YM00Y"]) {
    assert.ok(ids.includes(id));
  }
  assert.equal(result.quotes[0].source, "东方财富");
  assert.equal(result.quotes[0].comparisons.length, 1);
  assert.deepEqual({ ...result, quotes: result.quotes.map(({source, comparisons, ...rest}) => rest) }, {
    fetchedAt: "2026-02-10T06:00:00.000Z", stale: false,
    quotes: [
      { id: "1.000001", price: 3010.5, change: -2, percent: -0.07, high: 3020, low: 3000,
        open: 3012, previous: 3012.5, time: "2026-02-10T06:00:00.000Z" },
      { id: "103.NQ00Y", price: 20000, change: 0, percent: 0, high: null, low: null,
        open: null, previous: null, time: null },
    ],
  });

  now += 31_000;
  fetch.mock.mockImplementation(async () => response({ diff: [] }));
  assert.deepEqual(await getMarketQuotes(), { ...result, stale: true });
  now += 270_000;
  fetch.mock.mockImplementation(async () => { throw new Error("upstream address"); });
  await assert.rejects(getMarketQuotes(), { message: "Market data unavailable" });
  fetch.mock.mockImplementation(async () => response({ diff: [{ f13: 100, f12: "SPX", f2: 10 }] }));
  await assert.rejects(getMarketQuotes(), /unavailable/);
  assert.equal(fetch.mock.callCount(), 9);
  now += 10_001;
  const recovered = await getMarketQuotes();
  assert.equal(recovered.stale, false);
  assert.equal(recovered.quotes[0].id, "100.SPX");
});

test("分时与日线分开缓存，保留源时间和最新点位，丢弃无效点", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => response({
    market: 103, code: "ES00Y",
    trends: ["2026-02-10 07:00,4000,4001", null, "invalid,0,1", "2026-02-10 07:01,4001,-"],
    klines: ["2026-02-10,4000,4002.5"],
  }));
  const id = "103.ES00Y";
  const [day, month, concurrent] = await Promise.all(
    ["day", "month", "day"].map((range) => getMarketHistory(id, range)),
  );
  assert.deepEqual(day, { id, source: "东方财富", resolution: "minute", range: "day", points: [{ label: "2026-02-10 07:00", value: 4001 }] });
  assert.deepEqual(month, { id, source: "东方财富", resolution: "day", partial: true, range: "month", points: [{ label: "2026-02-10", value: 4002.5 }] });
  assert.deepEqual(concurrent, day);
  assert.deepEqual(await getMarketHistory(id, "month"), month);
  const east = fetch.mock.calls.map(c => c.arguments[0]).filter(url => url.includes("eastmoney"));
  assert.equal(east.length, 2);
  assert.ok(east.some(url => url.includes("trends2/get?ndays=1")));
  assert.ok(east.some(url => url.includes("kline/get?") && url.includes("lmt=3000")));
});

test("历史行情不接受错误代码、空序列、上游失败或过期缓存", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const data = { market: 100, code: "SPX", trends: ["2026-02-10 22:30,1,2"] };
  const fetch = t.mock.method(globalThis, "fetch", async () => response(data));
  const request = () => getMarketHistory("100.SPX", "day");
  const history = await request();
  now += 61_000;
  fetch.mock.mockImplementation(async () => { throw new Error("断连"); });
  assert.deepEqual(await request(), { ...history, stale: true });
  assert.deepEqual(await request(), { ...history, stale: true });
  assert.equal(fetch.mock.callCount(), 4);
  now += 270_000;
  for (const bad of [
    response({ ...data, code: "NDX" }),
    response({ ...data, trends: [] }),
    Response.json({ rc: 1, data }),
    new Response("upstream error", { status: 503 }),
  ]) {
    fetch.mock.mockImplementation(async () => bad.clone());
    await assert.rejects(request(), { message: "Market data unavailable" });
    now += 10_001;
  }
});

test("不在白名单的代码和周期在发出请求前拒绝", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => response({}));
  for (const [id, range] of [["1.000001&x", "day"], ["100.SPX", "year"], ["100.NDX", null]]) {
    await assert.rejects(getMarketHistory(id, range), { code: "BAD_MARKET" });
  }
  assert.equal(fetch.mock.callCount(), 0);
});
