// 同一份品种表用于行情服务的请求白名单与客户端的中文分组。代码为东方财富 secid。
export const MARKETS = [
  { group: "美股盘前 · 股指期货", filter: "盘前期货", items: [
    { id: "103.ES00Y", code: "ES", name: "标普500期货", spot: "100.SPX" },
    { id: "103.NQ00Y", code: "NQ", name: "纳指100期货", spot: "100.NDX100" },
    { id: "103.YM00Y", code: "YM", name: "道指期货", spot: "100.DJIA" },
  ] },
  { group: "A 股", filter: "A 股", items: [
    { id: "1.000001", code: "000001", name: "上证指数" },
    { id: "0.399001", code: "399001", name: "深证成指" },
    { id: "1.000300", code: "000300", name: "沪深300" },
    { id: "0.399006", code: "399006", name: "创业板指" },
    { id: "1.000688", code: "000688", name: "科创50" },
    { id: "1.000016", code: "000016", name: "上证50" },
  ] },
  { group: "美股", filter: "美股", items: [
    { id: "100.SPX", code: "SPX", name: "标普500" },
    { id: "100.NDX", code: "IXIC", name: "纳斯达克综合" },
    { id: "100.DJIA", code: "DJIA", name: "道琼斯工业" },
    { id: "100.NDX100", code: "NDX", name: "纳斯达克100" },
  ] },
  { group: "亚太", filter: "亚太", items: [
    { id: "100.HSI", code: "HSI", name: "恒生指数" },
    { id: "100.TWII", code: "TWII", name: "台湾加权" },
    { id: "100.N225", code: "N225", name: "日经225" },
    { id: "100.KS11", code: "KOSPI", name: "韩国综合" },
    { id: "100.SENSEX", code: "SENSEX", name: "印度孟买" },
    { id: "100.AS51", code: "ASX200", name: "澳洲标普200" },
  ] },
  { group: "欧洲", filter: "欧洲", items: [
    { id: "100.FTSE", code: "FTSE", name: "英国富时100" },
    { id: "100.GDAXI", code: "DAX", name: "德国 DAX" },
    { id: "100.FCHI", code: "CAC40", name: "法国 CAC 40" },
  ] },
  { group: "其他美洲市场", filter: "其他", items: [
    { id: "100.TSX", code: "TSX", name: "加拿大多伦多" },
    { id: "100.BVSP", code: "BVSP", name: "巴西圣保罗" },
  ] },
];

export const INSTRUMENTS = new Map(MARKETS.flatMap(({ items }) => items.map(item => [item.id, item])));
