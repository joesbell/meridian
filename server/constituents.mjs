import members from "./index-members.json" with { type: "json" };
import { INSTRUMENTS } from "../shared/markets.js";
import { sinaQuotes } from "./market-sources.mjs";

// 成分名单仅含证券代码，不存价格或名次。跨市场指数在各自上市市场取价。
const lists = {
  "1.000001": ["CNY", "shanghai-stock-exchange"],
  "1.000016": ["CNY", "shanghai-stock-exchange"],
  "1.000688": ["CNY", "shanghai-stock-exchange"],
  "1.000300": ["CNY", "shanghai-stock-exchange", "shenzhen-stock-exchange"],
  "0.399001": ["CNY", "shenzhen-stock-exchange"],
  "0.399006": ["CNY", "shenzhen-stock-exchange"],
  "100.SPX": ["USD", "sp-500-stocks"],
  "100.NDX100": ["USD", "nasdaq-100-stocks"],
  "100.DJIA": ["USD", "dow-jones-stocks"],
  "100.NDX": ["USD", "nasdaq-stocks"],
  "100.HSI": ["HKD", "hong-kong-stock-exchange"],
  "100.N225": ["JPY", "tokyo-stock-exchange"],
  "100.TWII": ["TWD", "taiwan-stock-exchange"],
  "100.KS11": ["KRW", "korea-stock-exchange"],
  "100.AS51": ["AUD", "asx-200-stocks"],
  "100.SENSEX": ["INR", "bse-india"],
  "100.FTSE": ["GBX", "london-stock-exchange"],
  "100.GDAXI": ["EUR", "deutsche-boerse-xetra"],
  "100.FCHI": ["EUR", "euronext-paris"],
  "100.TSX": ["CAD", "toronto-stock-exchange"],
  "100.BVSP": ["BRL", "brazil-stock-exchange"],
};

// 只读取公开列表中的数据数组，不执行站点脚本。按列名读取，缺值与零分别处理。
export function parseCompanies(html) {
  const table = html.match(/stockData:\{columns:(\[[^\]]+\]),rows:\[([\s\S]*?)\],noStart:/);
  if (!table) throw new Error("Missing company table");
  const columns = JSON.parse(table[1]);
  const indices = ["marketCap", "price", "change"].map(column => columns.indexOf(column) - 2);
  if (columns[0] !== "s" || columns[1] !== "n" || indices.some(idx => idx < 0)) throw new Error("Unexpected fields");
  const rows = [];
  for (const [, symbol, name, numbers] of table[2].matchAll(/\["([\w.\/-]+)",("(?:[^"\\]|\\.)*"),([^\[\]]+)\]/g)) {
    const fields = numbers.split(",");
    const [cap, price, percent] = indices.map(i => fields[i]?.trim() ? Number(fields[i]) : NaN);
    if (!(cap > 0 && Number.isFinite(cap))) continue;
    rows.push({
      code: symbol.split("/").at(-1), name: JSON.parse(name), cap,
      price: Number.isFinite(price) && price > 0 ? price : null,
      percent: Number.isFinite(percent) ? percent : null,
    });
  }
  return rows;
}

const listUrl = list => "https://stockanalysis.com/list/" + list + "/";
const listCache = new Map();
async function getList(list) {
  const existing = listCache.get(list);
  if (existing && Date.now() - existing.time < 300_000) return existing.promise;
  const promise = fetch(listUrl(list), { signal: AbortSignal.timeout(6500), redirect: "error" })
    .then(async res => {
      if (!res.ok) throw new Error("Stock list unavailable");
      const rows = parseCompanies(await res.text());
      if (!rows.length) throw new Error("Stock list empty");
      return rows;
    }).catch(error => {
      listCache.delete(list);
      throw error;
    });
  listCache.set(list, { time: Date.now(), promise });
  return promise;
}

export function rankCompanies(id, rows) {
  const allowed = members[id] && new Set(members[id].symbols.split(" "));
  const seen = new Set();
  return rows.filter(r => !allowed || allowed.has(r.code))
    .filter(r => id !== "100.KS11" || r.code.endsWith("0"))
    .sort((a, b) => b.cap - a.cap)
    .filter(r => {
      // Alphabet 等公司有多个上市股份类别。每家公司仅显示一个证券。
      const issuer = r.name.toLowerCase().replace(/\s+class [a-z]$/, "");
      if (seen.has(issuer)) return false;
      seen.add(issuer);
      return true;
    }).slice(0, 10);
}

function quoteSymbol(code, currency) {
  if (currency === "CNY") return (code.startsWith("6") ? "sh" : "sz") + code;
  if (currency === "USD") return "gb_" + code.toLowerCase().replace(".", "$");
  if (currency === "HKD") return "rt_hk" + code.padStart(5, "0");
}

export async function loadConstituents(id) {
  const [currency, ...names] = lists[id];
  const rows = (await Promise.all(names.map(getList))).flat();
  const top = rankCompanies(id, rows);
  if (!top.length) throw new Error("No matching constituents");
  const codes = top.map(r => quoteSymbol(r.code, currency));
  const live = codes[0] ? await sinaQuotes(codes).catch(() => null) : null;
  const stocks = top.map(({ code, name, price, percent }, index) => {
    const q = live?.get(codes[index]);
    return q
      ? { code, name: q.name || name, price: q.price, percent: q.percent, time: q.time, source: "新浪财经" }
      : { code, name, price, percent, source: "Stock Analysis" };
  });
  const checked = members[id]?.checked;
  return {
    id, name: INSTRUMENTS.get(id).name, currency, stocks, checked,
    fetchedAt: new Date(Date.now()).toISOString(),
    membership: members[id]?.url || listUrl(names[0]),
    sourceUrl: listUrl(names[0]),
  };
}
