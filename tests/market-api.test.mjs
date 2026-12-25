import test from "node:test";
import assert from "node:assert/strict";
import { createFeedMiddleware } from "../server/feedApi.mjs";
import { createBatch, insertNewsItems } from "../server/db.mjs";
import { appendSample } from "../src/market-samples.js";
import { formatDateTime, formatNumber, latestEntry } from "../src/feed-utils.js";

const api = createFeedMiddleware();
async function request(url, method = "GET") {
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(data) { this.body = JSON.parse(data); },
  };
  await api({ url, method }, res, () => { res.statusCode = 404; });
  return res;
}

test("行情路由只接受指定品种和周期的只读请求", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("upstream"); });
  assert.equal((await request("/api/markets", "POST")).statusCode, 405);
  assert.equal((await request("/api/markets/history?id=1.000001&range=week")).statusCode, 400);
  assert.equal((await request("/api/markets/history?id=100.UNKNOWN&range=day")).statusCode, 400);
  assert.equal((await request("/api/markets/unknown")).statusCode, 404);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await request("/api/markets/constituents?id=invalid")).statusCode, 400);
  assert.equal(fetch.mock.callCount(), 0);
  const failure = await request("/api/markets/history?id=1.000001&range=day");
  assert.equal(failure.statusCode, 502);
  assert.equal(failure.body.error, "行情源暂不可用");
  assert.equal((await request("/api/feed")).statusCode, 200);
  assert.equal(fetch.mock.callCount(), 3);
});

test("空新闻库也可查看期货报价和分时走势", async t => {
  t.mock.method(globalThis, "fetch", async url => Response.json({
    rc: 0,
    data: url.includes("trends2")
      ? { code: "NQ00Y", market: 103, trends: ["2026-05-05 08:10,10,11"] }
      : { diff: [{ f12: "NQ00Y", f13: 103, f2: 11, f3: 0 }] },
  }));
  const quote = await request("/api/markets");
  assert.equal(quote.statusCode, 200);
  assert.equal(quote.headers["cache-control"], "no-store");
  assert.equal(quote.body.quotes[0].id, "103.NQ00Y");
  const history = await request("/api/markets/history?id=103.NQ00Y&range=day");
  assert.deepEqual(history.body.points, [{ label: "2026-05-05 08:10", value: 11 }]);
});

test("翻页文章可单独读取，错误类型和不存在的 ID 返回 404", async () => {
  const batch = createBatch("10:00", 10, "scheduled");
  insertNewsItems(batch, [{ id: "news/id", title: "文章", category: "商业", url: "https://example.org/" }]);
  assert.equal((await request("/api/item?type=news&id=news%2Fid")).body.title, "文章");
  assert.equal((await request("/api/item?type=repo&id=news%2Fid")).statusCode, 404);
  assert.equal((await request("/api/item?type=news&id=x")).statusCode, 404);
});

test("栏目入库时间按北京时间取本栏最新值，缺失数据不补零或 1970 年", () => {
  const items = [{ createdAt: "2026-08-24T10:00:00Z" }, { createdAt: "2026-08-26T20:01:00Z" }];
  assert.equal(latestEntry(items), "2026-08-27 04:01");
  assert.equal(latestEntry([]), "");
  assert.equal(formatDateTime(null), "");
  assert.equal(formatNumber(""), "—");
  assert.equal(formatNumber(0), "0");
});

test("本页采样按源时间合并，同分钟去重，长间隔不连线，不补缺失价格", () => {
  const sample = (second, price) => ({ time: new Date(Date.UTC(2026, 3, 8, 9, 0, second)).toISOString(), price });
  const first = appendSample([], sample(0, 220));
  const sameMinute = appendSample(first, sample(50, 221));
  assert.equal(sameMinute.length, 1);
  assert.equal(sameMinute[0].label, "2026-04-08 17:00");
  assert.equal(sameMinute[0].value, 221);
  const next = appendSample(sameMinute, sample(70, 219));
  assert.deepEqual(next.map(p => p.value), [221, 219]);
  assert.equal(appendSample(next, sample(30, 220)), next);
  assert.equal(appendSample(next, sample(120, null)), next);
  assert.equal(appendSample(next, { price: 100 }), next);
  assert.deepEqual(appendSample(next, sample(300, 210)).map(p => p.value), [210]);
});
