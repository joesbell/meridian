import assert from "node:assert/strict";
import test from "node:test";
import { marketTime, parseSina } from "../server/market-sources.mjs";
import { mergeQuotes, getMarketHistory, getMarketConstituents } from "../server/markets.mjs";
import { normalizePoints, slicePeriod } from "../server/market-history.mjs";
import { parseCompanies, rankCompanies } from "../server/constituents.mjs";
import { appendSample, trackIntraday } from "../src/market-samples.js";

test("时区支持美东冬夏令时和北京时间", () => {
  assert.equal(marketTime("2025-01-08 09:30", true), "2025-01-08T14:30:00.000Z");
  assert.equal(marketTime("2025-07-08 09:30", true), "2025-07-08T13:30:00.000Z");
  assert.equal(marketTime("20250108093001"), "2025-01-08T01:30:01.000Z");
});

test("新浪期货从同一行取最新价与基准价，不取买一或卖一", () => {
  const q = parseSina("hf_ES", "5010,,5011,5012,5050,4900,10:00:00,5000,4990,0,1,2,2025-01-02".split(","));
  assert.deepEqual(q, { price:5010,previous:5000,open:4990,high:5050,low:4900,time:"2025-01-02T02:00:00.000Z",change:10,percent:0.2 });
  assert.equal(parseSina("hf_ES", ["-"]), null);
});

test("同一时刻优先新浪，明显过时则切换整行，保留核对信息", () => {
  const sina = { id:"100.SPX", source:"新浪财经", time:"2026-01-01T01:01:00Z", price:22, previous:20 };
  const tx = { ...sina, source:"腾讯行情", price:23, previous:21, time:"2026-01-01T01:01:50Z" };
  assert.equal(mergeQuotes([[sina],[tx]])[0].price, 22);
  const fresh = { ...sina, source:"东方财富", price:25, previous:24, time:"2026-01-01T01:02:03Z" };
  const [result] = mergeQuotes([[sina],[tx],[fresh]]);
  assert.equal(result.source, "东方财富");
  assert.equal(result.previous, 24);
  assert.equal(result.comparisons.length, 3);
});

test("分时按分钟替换尾点，保留更早数据，丢弃跨休市空档", () => {
  const base = [{label:"2026-02-09 10:00",value:4},{label:"2026-02-09 10:01",value:5}];
  const sample = appendSample([], { time:"2026-02-09T02:01:27Z",price:6 });
  assert.equal(trackIntraday(base,sample).at(-1).value,6);
  assert.equal(base[1].value,5);
  const next = appendSample(sample,{time:"2026-02-09T02:02:00Z",price:7});
  assert.deepEqual(trackIntraday(base,next).map(p=>p.value), [4,6,7]);
  const early = appendSample([], {time:"2026-02-09T02:00:32Z",price:20});
  assert.equal(trackIntraday(base, early, true).at(-1).value,20);
  const afterBreak = appendSample(next,{time:"2026-02-09T05:01:00Z",price:8});
  assert.equal(trackIntraday(base,afterBreak),base);
});

test("周期按最近实际交易日倒推，去重排序且注明历史不足", () => {
  const rows = normalizePoints([["2026-02-05",6],["2021-01-20",3],["2020-02-05",1],["2025-02-05",4],["2026-02-05",7]],false);
  assert.deepEqual(slicePeriod(rows,"1y").points.map(p=>p.value),[4,7]);
  assert.equal(slicePeriod(rows,"5y").partial,false);
  assert.equal(slicePeriod(rows,"10y").partial,true);
  assert.equal(slicePeriod(Array(35).fill(rows[0]),"month").points.length,30);
});

test("期货关联现货名单，按市值排序，同一公司双股只显示一次，零涨幅有效",async t=>{
  const html='stockData:{columns:["s","n","sp500Weight","price","change","marketCap"],rows:[["ONE","ABC",1,10,0,130],["TWO","ABC",2,9,-.12,110],["BE","DEF",3,5,.25,140]],noStart:1}';
  const ranked=rankCompanies("100.SPX",parseCompanies(html));
  assert.deepEqual(ranked.map(r=>r.code),["BE","ONE"]);
  assert.deepEqual(ranked.map(r=>r.percent),[0.25,0]);
  const fetch=t.mock.method(globalThis,"fetch",async url=>url.includes("stockanalysis")?new Response(html):new Response("",{status:503}));
  const a=await getMarketConstituents("103.ES00Y");
  assert.equal(a.id,"100.SPX");
  assert.equal(a.stocks[0].source,"Stock Analysis");
  assert.deepEqual(a,await getMarketConstituents("100.SPX"));
  assert.equal(fetch.mock.callCount(),2);
});

test("Naver 季线保留 41 个真实季度点，短历史不会假填",async t=>{
  const priceInfos=Array.from({length:48},(_,i)=>({localDate:new Date(Date.UTC(2015,i*3,1)).toISOString().slice(0,10).replaceAll("-",""),closePrice:i+10}));
  t.mock.method(globalThis,"fetch",async()=>Response.json({code:".N225",periodType:"quarterCandle",priceInfos}));
  const result=await getMarketHistory("100.N225","10y");
  assert.equal(result.resolution,"quarter");
  assert.equal(result.points.length,41);
  assert.equal(result.partial,false);
});
