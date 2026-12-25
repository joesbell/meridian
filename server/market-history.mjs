import { marketTime, numeric, symbols } from "./market-sources.mjs";

const naverCodes = {
  "100.N225": ".N225", "100.KS11": "KOSPI", "100.SENSEX": ".BSESN",
  "100.TWII": ".TWII", "100.AS51": ".AXJO", "100.GDAXI": ".GDAXI",
  "100.FTSE": ".FTSE", "100.FCHI": ".FCHI", "100.BVSP": ".BVSP",
};

// S&P/TSX Composite 的已核对历年年末点位。只在新浪缺少早期年份时补年线，
// 不把年末点位当成日行情。https://en.wikipedia.org/wiki/S%26P/TSX_Composite_Index#Annual_returns
// 2023–2025 使用新浪财经实际年末收盘记录。
const tsxYearEnds = {
  2016: 15287.59, 2017: 16209.13, 2018: 14322.86, 2019: 17063.43,
  2020: 17433.36, 2021: 21222.84, 2022: 19384.92,
  2023: 20958.44, 2024: 24727.94, 2025: 31712.76,
};

function tsxAnnual(series, range) {
  const year = Number(series.points.at(-1).label.slice(0, 4));
  const start = year - parseInt(range, 10);
  const closes = { ...tsxYearEnds };
  for (const point of series.points) closes[point.label.slice(0, 4)] = point.value;
  const points = [];
  for (let y = start; y <= year; y++) {
    if (!closes[y]) return series;
    points.push({ label: String(y), value: closes[y] });
  }
  return { ...series, source: "TSX 年末记录 + 新浪财经", resolution: "year", points, partial: false };
}

export function normalizePoints(rows, day) {
  const sorted = new Map();
  for (const [label, raw] of rows) {
    const value = numeric(raw);
    if (!(value > 0) || typeof label !== "string") continue;
    if (!(day ? /^\d{4}-\d\d-\d\d \d\d:\d\d$/ : /^\d{4}-\d\d-\d\d$/).test(label)) continue;
    const date = Date.parse(label.replace(" ", "T") + (day ? ":00+08:00" : "T00:00:00Z"));
    if (Number.isFinite(date)) sorted.set(label, value);
  }
  return Array.from(sorted, ([label, value]) => ({ label, value })).sort((a, b) => a.label.localeCompare(b.label));
}

export function slicePeriod(points, range) {
  if (!points.length) throw new Error("No history");
  if (range === "day") return { points };
  if (range === "month") return { points: points.slice(-30), partial: points.length < 30 };
  const cutoff = new Date(points.at(-1).label);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - parseInt(range, 10));
  const start = cutoff.toISOString().slice(0, 10);
  const partial = Date.parse(points[0].label) - cutoff.getTime() > 14 * 86400_000;
  return { points: points.filter(point => point.label >= start), partial };
}

async function json(url) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error("History request failed");
  return response.json();
}

async function sinaHistory(id, day, weekly) {
  const [sina, tx] = symbols[id];
  if (sina.startsWith("hf_")) {
    const op = day ? "getGlobalFuturesMinLine" : "getGlobalFuturesDailyKLine";
    const data = await json("https://stock2.finance.sina.com.cn/futures/api/json.php/GlobalFuturesService." + op + "?symbol=" + sina.slice(3));
    if (!day) return data.map(row => [row.date, row.close]);
    // 第一行含合约信息，取最后的完整日期和其前第 4 列的点位。
    return data.minLine_1d.map(row => [row.at(-1)?.slice(0, 16), row.at(-5)]);
  }
  if (sina.startsWith("gb_")) {
    if (!day) {
      const data = await json("https://stock.finance.sina.com.cn/usstock/api/json.php/US_MinKService.getDailyK?symbol=" + tx.slice(2));
      return data.map(row => [row.d, row.c]);
    }
    const data = await json("https://quotes.sina.cn/us/api/json_v2.php/US_MinlineNService.getMinline?symbol=" + tx.slice(2) + "&day=1");
    const rows = data.at(-1);
    return rows.map(row => {
      const instant = marketTime(rows[0].date + " " + row.m, true);
      const label = instant && new Date(Date.parse(instant) + 8 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
      return [label, row.price];
    });
  }
  if (sina.startsWith("b_")) {
    const data = await json("https://gi.finance.sina.com.cn/hq/" + (day ? "min" : "daily") + "?symbol=" + sina.slice(2) + (day ? "" : "&num=1000"));
    const rows = data.result.data;
    if (!day) return rows.map(row => [row.d, row.c]);
    let date = rows[0][4];
    return rows.map((row, i) => {
      if (i && row[0] < rows[i-1][0]) date = new Date(Date.parse(date) + 86400_000).toISOString().slice(0, 10);
      return [date + " " + row[0], row[1]];
    });
  }
  const params = day ? "scale=1&ma=no&datalen=250" : weekly ? "scale=1200&ma=no&datalen=550" : "scale=240&ma=no&datalen=300";
  const rows = await json("https://quotes.sina.cn/cn/api/json_v2.php/CN_MarketDataService.getKLineData?symbol=" + sina + "&" + params);
  const date = rows.at(-1).day.slice(0, 10);
  return rows.filter(row => !day || row.day.startsWith(date)).map(row => [row.day.slice(0, day ? 16 : 10), row.close]);
}

async function tencentHistory(id, day, weekly) {
  const [, code] = symbols[id];
  const base = "https://web.ifzq.gtimg.cn/appstock/app/";
  if (day) {
    const data = (await json(base + "minute/query?code=" + code)).data[code].data;
    const date = data.date.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
    return data.data.map(row => [date + " " + row.slice(0, 2) + ":" + row.slice(2, 4), row.split(" ")[1]]);
  }
  const scale = weekly ? "week" : "day";
  const payload = await json(base + "fqkline/get?param=" + code + "," + scale + ",,,550,qfq");
  return payload.data[code][scale].map(row => [row[0], row[2]]);
}

async function eastHistory(id, day) {
  const path = day ? "trends2/get?ndays=1&iscr=0" : "kline/get?klt=101&fqt=0&end=20991231&lmt=3000";
  const { rc, data } = await json("https://push2his.eastmoney.com/api/qt/stock/" + path + "&fields1=f1,f2,f3&fields2=f51,f52,f53&secid=" + id);
  if (rc !== 0 || data.market + "." + data.code !== id) throw new Error("Mismatched market");
  return (day ? data.trends : data.klines).filter(row => typeof row === "string").map(line => {
    const [label, , value] = line.split(",");
    return [label, value];
  });
}

async function naverHistory(id, range) {
  const code = naverCodes[id];
  const market = code === "KOSPI" ? "domestic" : "foreign";
  const resolution = range === "10y" ? "quarter" : "month";
  const count = resolution === "quarter" ? 41 : 61;
  const type = resolution + "Candle";
  const result = await json("https://api.stock.naver.com/chart/" + market + "/index/" + code + "?periodType=" + type);
  if (result.code !== code || result.periodType !== type) throw new Error("Mismatched index");
  const rows = result.priceInfos.map(row => [row.localDate.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3"), row.closePrice]);
  const points = normalizePoints(rows, false).slice(-count);
  if (!points.length) throw new Error("Empty candles");
  // 季线的 localDate 是季度起始日，前端按季度标注，不把它当作当日收盘价。
  return { id, range, resolution, source: "Naver Finance", points, partial: points.length < count };
}

export async function loadHistory(id, range) {
  const day = range === "day";
  const long = range === "5y" || range === "10y";
  const [s, t] = symbols[id];
  if (long && naverCodes[id]) {
    try {
      return await naverHistory(id, range);
    } catch {
      // 长周期缺失时继续尝试其他来源，前端明确提示有效跨度。
    }
  }
  const weekly = long && /^(sh|sz|rt_hk)/.test(s);
  const providers = [];
  if (s !== "rt_hkHSI") providers.push(["新浪财经", sinaHistory, weekly]);
  if (t && !(day && t.startsWith("us"))) providers.push(["腾讯行情", tencentHistory, long]);
  providers.push(["东方财富", eastHistory, false]);
  let best;
  for (const [source, fetchRows, week] of providers) {
    try {
      const series = slicePeriod(normalizePoints(await fetchRows(id, day, week), day), range);
      const value = { id, range, source, resolution: day ? "minute" : week ? "week" : "day", ...series };
      if (!value.partial) return value;
      if (!best || value.points[0].label < best.points[0].label) best = value;
    } catch {
      // 同一个周期只使用一家提供的整条序列，避免拼接不同连续合约或时区。
    }
  }
  if (best && long && id === "100.TSX" && best.source === "新浪财经") return tsxAnnual(best, range);
  if (best) return best;
  throw new Error("No history");
}
