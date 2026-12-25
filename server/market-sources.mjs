// 同一品种在各站的代码不同，特别注意纳斯达克综合与纳斯达克 100。
export const symbols = {
  "1.000001": ["sh000001", "sh000001"], "0.399001": ["sz399001", "sz399001"],
  "1.000300": ["sh000300", "sh000300"], "0.399006": ["sz399006", "sz399006"],
  "1.000688": ["sh000688", "sh000688"], "1.000016": ["sh000016", "sh000016"],
  "100.SPX": ["gb_$inx", "us.INX"], "100.NDX": ["gb_ixic", "us.IXIC"],
  "100.NDX100": ["gb_ndx", "us.NDX"], "100.DJIA": ["gb_dji", "us.DJI"],
  "103.ES00Y": ["hf_ES"], "103.NQ00Y": ["hf_NQ"], "103.YM00Y": ["hf_YM"],
  "100.HSI": ["rt_hkHSI", "hkHSI"], "100.TWII": ["b_TWJQ"], "100.N225": ["b_NKY"],
  "100.KS11": ["b_KOSPI"], "100.SENSEX": ["b_SENSEX"], "100.AS51": ["b_AS51"],
  "100.FTSE": ["b_UKX"], "100.GDAXI": ["b_DAX"], "100.FCHI": ["b_CAC"],
  "100.TSX": ["b_GSPTSE"], "100.BVSP": ["b_IBOV"],
};

export function numeric(value) {
  if (typeof value === "string" && value.trim()) value = Number(value);
  return Number.isFinite(value) ? value : null;
}

// 腾讯美股时间与新浪美股分时均以纽约当地时间返回。
const nyClock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" });
export function marketTime(input, newYork = false) {
  const stamp = input?.replaceAll("/", "-").replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/, "$1-$2-$3 $4:$5:$6");
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?$/.test(stamp)) return null;
  const time = Date.parse(stamp.replace(" ", "T") + (newYork ? "-05:00" : "+08:00"));
  if (!Number.isFinite(time)) return null;
  const summer = newYork && Number(nyClock.format(time)) !== Number(stamp.slice(11, 13));
  return new Date(time - (summer ? 3600000 : 0)).toISOString();
}

function readFields(body, pattern, separator) {
  return new Map([...body.matchAll(pattern)].map(([, code, value]) => [code, value.split(separator)]));
}

async function quoteText(url, referer) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3500), headers: { referer } });
  if (!response.ok) throw new Error("Quote request failed");
  return new TextDecoder("gb18030").decode(await response.arrayBuffer());
}

function buildQuote(price, previous, open, high, low, time) {
  const [last, base, start, max, min] = [price, previous, open, high, low].map(numeric);
  if (!(last > 0) || !(base > 0) || !time || Date.parse(time) > Date.now() + 120000) return null;
  const change = last - base;
  return {
    price: last, previous: base, open: start > 0 ? start : null,
    high: max > 0 ? max : null, low: min > 0 ? min : null, time,
    change: +change.toFixed(4), percent: +(100 * change / base).toFixed(2),
  };
}

export function parseSina(code, a) {
  if (!a?.length) return null;
  if (code.startsWith("hf_")) return buildQuote(a[0], a[7], a[8], a[4], a[5], marketTime(a[12] + " " + a[6]));
  if (code.startsWith("gb_")) return buildQuote(a[1], a[26], a[5], a[6], a[7], marketTime(a[3]));
  if (code.startsWith("b_")) return buildQuote(a[1], a[9], a[8], a[10], a[11], marketTime(a[6] + " " + a[7]));
  if (code.startsWith("rt_hk")) return buildQuote(a[6], a[3], a[2], a[4], a[5], marketTime(a[17] + " " + a[18]));
  return buildQuote(a[3], a[2], a[1], a[4], a[5], marketTime(a[30] + " " + a[31]));
}

export async function sinaQuotes(codes) {
  const text = await quoteText("https://hq.sinajs.cn/list=" + codes.join(","), "https://finance.sina.com.cn/");
  const values = readFields(text, /var hq_str_([\w.$-]+)="([^"]+)"/g, ",");
  const result = new Map();
  for (const code of codes) {
    const fields = values.get(code);
    const quote = parseSina(code, fields);
    if (quote) result.set(code, { ...quote, name: fields[code.startsWith("rt_hk") ? 1 : 0] });
  }
  return result;
}

export async function indexQuotes(sina) {
  const codes = Object.values(symbols).map(pair => pair[sina ? 0 : 1]).filter(Boolean);
  const values = sina ? await sinaQuotes(codes) : readFields(
    await quoteText("https://qt.gtimg.cn/q=" + codes.join(","), "https://gu.qq.com/"),
    /v_([\w.]+)="([^"]+)"/g, "~",
  );
  const quotes = [];
  for (const [id, [s, t]] of Object.entries(symbols)) {
    const a = values.get(t);
    const q = sina ? values.get(s) : a && buildQuote(a[3], a[4], a[5], a[33], a[34], marketTime(a[30], t.startsWith("us")));
    if (!q) continue;
    const { name, ...fields } = q;
    quotes.push({ id, source: sina ? "新浪财经" : "腾讯行情", ...fields });
  }
  if (!quotes.length) throw new Error("No quotes");
  return quotes;
}
