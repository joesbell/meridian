import { useEffect, useRef, useState } from "react";
import { ArrowClockwise, ArrowDown, ArrowLeft, ArrowRight, ChartLineUp } from "@phosphor-icons/react";
import { INSTRUMENTS, MARKETS } from "../shared/markets";
import { MarketChart } from "./MarketChart";
import { MARKET_RANGES, QUOTE_INTERVAL } from "../shared/market-ranges";
import { appendSample, trackIntraday } from "./market-samples";
import { formatDateTime } from "./feed-utils";
import "./markets.css";

const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const valueOf = (n) => Number.isFinite(n) ? number.format(n) : "—";
const signed = (n, unit = "") => Number.isFinite(n) ? (n > 0 ? "+" : "") + number.format(n) + unit : "—";
const tone = (n) => n > 0 ? "up" : n < 0 ? "down" : "flat";
const quoteTime = (q, seconds = false) => q?.time
  ? formatDateTime(q.time).slice(5) + (seconds ? q.time.slice(16, 19) : "")
  : "时间未知";
const previewIds = ["1.000001", "100.SPX", "103.NQ00Y"];

// 每个在屏面板只有一个刷新计时器。切换品种或周期时取消旧请求。
function useMarketResource(url, interval, refresh = 0) {
  const [state, setState] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let disposed = false;
    let request;
    let timer;
    async function load() {
      clearTimeout(timer);
      if (disposed || request || document.hidden) return;
      request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 16_000);
      setState(old => ({ ...old, loading: true }));
      try {
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error();
        const payload = await response.json();
        if (url === "/api/markets") {
          if (!payload.quotes?.length) throw new Error();
          payload.byId = new Map(payload.quotes.map(q => [q.id, q]));
        } else if (!(payload.points?.length || payload.stocks?.length)) throw new Error();
        if (!disposed) setState(old => {
          const samples = new Map();
          if (payload.byId && !payload.stale && interval === QUOTE_INTERVAL) {
            for (const q of payload.quotes) {
              samples.set(q.id, appendSample(old.samples?.get(q.id) || [], q));
            }
          }
          return { data: payload, samples, loading: false, failed: false };
        });
      } catch {
        if (!disposed) setState(old => ({
          data: Date.now() - Date.parse(old.data?.fetchedAt) < 300_000 ? old.data : undefined,
          loading: false,
          failed: true,
        }));
      } finally {
        clearTimeout(timeout);
        request = null;
        if (!disposed && !document.hidden) timer = setTimeout(load, interval);
      }
    }
    const resume = () => {
      if (document.hidden) clearTimeout(timer);
      else load();
    };
    timer = setTimeout(load, 0);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      disposed = true;
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [url, interval, attempt, refresh]);

  return { ...state, retry: () => setAttempt(n => n + 1) };
}

export function MarketPreview({ onOpen }) {
  const { data, failed } = useMarketResource("/api/markets", 60_000);
  return (
    <button className="market-preview" onClick={onOpen} aria-label="打开全球行情，查看 A 股、美股和盘前期货">
      <span className="market-preview__head">
        <ChartLineUp weight="bold" /> 全球行情
        <small>{failed || data?.stale ? (data ? "上次行情" : "行情暂缺") : "多源报价 · 可能延迟"}</small>
        <ArrowRight weight="bold" />
      </span>
      <span className="market-preview__quotes">
        {previewIds.map(id => {
          const q = data?.byId.get(id);
          return (
            <span key={id} title={q ? "北京时间 " + quoteTime(q) : "暂无报价"}>
              {INSTRUMENTS.get(id).name}
              <strong>{valueOf(q?.price)}</strong>
              <em data-move={tone(q?.percent)}>{signed(q?.percent, "%")}</em>
            </span>
          );
        })}
      </span>
    </button>
  );
}

function DayRange({ quote, retry }) {
  const { low, high, price } = quote;
  const position = 100 * (price - low) / (high - low);
  return (
    <div className="market-range">
      <div role="status">分时暂不可用，显示当日区间 <button onClick={retry}>重试</button></div>
      <div className="market-range__track" aria-label={`最新价位于当日区间的 ${Math.round(position)}%`}>
        <i style={{ left: position + "%" }} />
      </div>
      <div><span>最低 {valueOf(low)}</span><span>最高 {valueOf(high)}</span></div>
    </div>
  );
}

function PriceChart({ item, quote, samples, range, refresh }) {
  const { data, failed, retry } = useMarketResource(
    "/api/markets/history?id=" + item.id + "&range=" + range, range === "day" ? 60_000 : 300_000, refresh,
  );
  if (failed && range === "day" && samples?.length >= 2) {
    return (
      <>
        <MarketChart points={samples} name={item.name + "本页采样"} range="day" />
        <span className="chart-stale" role="status">分时暂缺 · 本页采样 {samples.length} 个点</span>
      </>
    );
  }
  if (failed && range === "day" && quote?.low > 0 && quote.high > quote.low
    && quote.price >= quote.low && quote.price <= quote.high) {
    return <DayRange quote={quote} retry={retry} />;
  }
  if (failed) return <div className="market-message" role="status">走势暂不可用<button onClick={retry}>重试</button></div>;
  if (!data) return <div className="market-message" role="status">正在读取走势…</div>;
  const day = range === "day";
  const latest = samples?.at(-1);
  const sameSource = !item.spot || latest?.source === data.source;
  const endStamped = data.source === "新浪财经" && /^[01]\./.test(item.id);
  const points = day && sameSource && !data.stale ? trackIntraday(data.points, samples, endStamped) : data.points;
  const unit = { minute: "分时", day: "日线", week: "周线", month: "月线", quarter: "季线", year: "年线" }[data.resolution];
  return (
    <>
      <MarketChart points={points} name={item.name} range={range} resolution={data.resolution} />
      <div className="chart-caption">
        <span>{data.source} · {unit}</span>
        {data.stale ? <span role="status">上次走势 · 截至 {data.points.at(-1).label}</span>
          : day ? <span>{sameSource ? "北京时间" : "分时与报价来源不同"} · {points.at(-1).label.slice(5)}</span>
          : data.resolution === "quarter" ? <span>{data.partial && "仅有 "}{points[0].label.slice(0,4)} Q{Math.ceil(+points[0].label.slice(5,7)/3)} 至 {points.at(-1).label.slice(0,4)} Q{Math.ceil(+points.at(-1).label.slice(5,7)/3)}</span>
          : <span className={data.partial ? "partial" : ""}>{data.partial ? "仅有 " : ""}{points[0].label.slice(0,7)} 至 {points.at(-1).label.slice(0,7)}</span>}
      </div>
    </>
  );
}

function QuoteComparison({ quote }) {
  if (!quote?.comparisons?.length) return null;
  return (
    <details className="quote-compare">
      <summary>{quote.source} · {quote.comparisons.length > 1 ? "多源核对" : "仅此来源可用"}</summary>
      <div className="compare-table">
        <div><span>行情源</span><span>点位</span><span>涨跌幅</span><span>基准价</span><span>北京时间</span></div>
        {quote.comparisons.map(row => (
          <div key={row.source} className={row.source === quote.source ? "is-primary" : ""}>
            <span>{row.source}</span>
            <span>{valueOf(row.price)}</span>
            <span data-move={tone(row.percent)}>{signed(row.percent, "%")}</span>
            <span>{valueOf(row.previous)}</span>
            <span>{quoteTime(row, true)}</span>
          </div>
        ))}
      </div>
      <p>优先采用新浪财经。其他来源的时间领先超过 1 分钟时，采用较新的完整报价。时间为各站的更新时间，可能晚于实际成交。不同来源的期货合约与基准价可能有差异。</p>
    </details>
  );
}

const stockPrice = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

function Constituents({ item, refresh }) {
  const { data, failed, loading, retry } = useMarketResource(
    "/api/markets/constituents?id=" + item.id, 30_000, refresh,
  );
  const sources = [...new Set(data?.stocks.map(row => row.source))];
  const title = item.spot ? INSTRUMENTS.get(item.spot).name : item.name;
  return (
    <section className="stock-leaders" aria-label={title + "成分股"}>
      <header>
        <h3>{title} · 成分股</h3>
        <span>市值前 10{data && " · " + data.currency}</span>
      </header>
      {!data && (failed
        ? <div className="market-message" role="status">成分股暂不可用<button onClick={retry}>重试</button></div>
        : <div className="market-message" role="status">正在读取成分股…</div>)}
      {data && (
        <>
          <table aria-label={title + "成分公司当日涨跌"} aria-busy={loading}>
            <thead>
              <tr><th>排名</th><th>公司 / 代码</th><th>最新价</th><th>当日涨跌幅</th></tr>
            </thead>
            <tbody>
              {data.stocks.map((stock, rank) => (
                <tr key={stock.code} title={stock.source + (stock.time ? " · " + quoteTime(stock, true) + " 北京时间" : "")}>
                  <td>{String(rank + 1).padStart(2, "0")}</td>
                  <th scope="row"><span title={stock.name}>{stock.name}</span><small>{stock.code}</small></th>
                  <td>{Number.isFinite(stock.price) ? stockPrice.format(stock.price) : "—"}</td>
                  <td data-move={tone(stock.percent)}>{signed(stock.percent, "%")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="stock-provenance">
            <span>{data.stale || failed ? "上次数据" : "获取于"} {formatDateTime(data.fetchedAt).slice(5)} · {sources.join(" / ")}</span>
            <span>{data.stocks.length < 10 && "部分缺失 · "}
              <a href={data.membership} target="_blank" rel="noreferrer">成分范围{data.checked ? " " + data.checked : ""}</a>
              {" · "}<a href={data.sourceUrl} target="_blank" rel="noreferrer">总市值排序</a>
            </span>
          </div>
          <p>按可匹配公司的总市值排序，同一家公司只列一次。涨跌幅为个股当日变化{item.spot ? "，不代表盘前期货涨跌" : "，不随图表周期改变"}。</p>
        </>
      )}
    </section>
  );
}

function QuoteDetail({ item, data, onSelect, refresh, samples, onSwitch }) {
  const [range, setRange] = useState("day");
  const panel = useRef(null);
  useEffect(() => {
    panel.current.scrollTop = 0;
  }, [item.id]);
  const q = data?.byId.get(item.id);
  const pair = item.spot ? INSTRUMENTS.get(item.spot) : MARKETS[0].items.find(f => f.spot === item.id);
  const pairQuote = pair && data?.byId.get(pair.id);
  return (
    <section className="market-detail" aria-label="行情详情" ref={panel}>
      <div className="market-detail__label">
        <span>{item.code} · {item.spot ? "连续期货 · 参考价" : "指数"}</span>
        <span>{q ? quoteTime(q, true) + " 北京时间" : "暂无报价"}</span>
      </div>
      <h2>{item.name}</h2>
      <div className="market-detail__price">
        <strong>{valueOf(q?.price)}</strong>
        <span data-move={tone(q?.percent ?? q?.change)}>{signed(q?.change)}　{signed(q?.percent, "%")}</span>
      </div>
      <div className="quote-tools">
        <QuoteComparison key={item.id} quote={q} />
        <button className="market-switch" onClick={onSwitch}>切换指数<ArrowDown weight="bold" /></button>
      </div>
      <div className="market-ranges" role="group" aria-label="走势周期">
        {[...MARKET_RANGES].map(([key, label]) => (
          <button key={key} aria-pressed={range === key} onClick={() => setRange(key)}>{label}</button>
        ))}
      </div>
      <div className="market-plot" data-trend={range === "day" ? tone(q?.percent) : "flat"}>
        <PriceChart key={item.id + range} item={item} quote={q} samples={samples} range={range} refresh={refresh} />
      </div>
      <dl className="market-stats">
        {[[item.spot ? "基准价" : "昨收", q?.previous], ["开盘", q?.open], ["最高", q?.high], ["最低", q?.low]].map(([label, val]) =>
          <div key={label}><dt>{label}</dt><dd>{valueOf(val)}</dd></div>
        )}
      </dl>
      {pair && (
        <button className="market-pair" onClick={() => onSelect(pair)}>
          <span>{item.spot ? "对应现货" : "对应期货"}</span>
          <b>{pair.name}
            <small>{pairQuote ? quoteTime(pairQuote) + " 北京时间" : "暂无报价"}</small>
          </b>
          <span>{valueOf(pairQuote?.price)}</span>
          <em data-move={tone(pairQuote?.percent)}>{signed(pairQuote?.percent, "%")}</em>
          <ArrowRight weight="bold" />
        </button>
      )}
      {item.spot && <p className="market-note">股指期货可作美股盘前参考。涨跌按行情源基准价计算，期货与现货的报价时间可能不同。</p>}
      <Constituents key={item.spot || item.id} item={item} refresh={refresh} />
    </section>
  );
}

export function MarketBoard({ onBack }) {
  const [filter, setFilter] = useState("全部");
  const [selected, setSelected] = useState(MARKETS[0].items[0]);
  const [refresh, setRefresh] = useState(0);
  const { data, failed, loading, samples } = useMarketResource("/api/markets", QUOTE_INTERVAL, refresh);
  const retry = () => setRefresh(n => n + 1);
  const list = useRef(null);
  const stale = data?.stale || failed;
  const select = (item) => {
    setSelected(item);
    if (window.scrollY) window.scrollTo(0, 0);
  };
  const chooseGroup = (group, item = group?.items[0]) => {
    setFilter(group?.filter || "全部");
    list.current.scrollTop = 0;
    select(item || MARKETS[0].items[0]);
  };
  return (
    <div className="markets">
      <header className="market-head">
        {onBack && <button className="market-back" onClick={onBack}><ArrowLeft weight="bold" /> 返回</button>}
        <h1>全球行情</h1>
        <span className="market-kicker">GLOBAL MARKETS</span>
        <span role="status" className="market-source">
          {stale ? (data ? "更新失败 · 上次行情" : "行情暂不可用") : "每10秒跟踪 · 可能延迟"}
        </span>
        <button className="market-refresh" aria-label="刷新行情" title="刷新行情" disabled={loading} onClick={retry}>
          <ArrowClockwise weight="bold" className={loading ? "spin" : ""} />
        </button>
      </header>
      <div className="market-filters" role="group" aria-label="市场分类">
        <button aria-pressed={filter === "全部"} onClick={() => chooseGroup(null)}>全部</button>
        {MARKETS.map(group =>
          <button key={group.filter} aria-pressed={filter === group.filter} onClick={() => chooseGroup(group)}>
            {group.filter}
          </button>
        )}
      </div>
      {failed && !data && <div className="market-message" role="alert">未能获取最新报价<button onClick={retry}>重新加载</button></div>}
      <div className="market-grid">
        <div className="market-list" ref={list}>
          {MARKETS.filter(group => filter === "全部" || group.filter === filter).map(group => (
            <section key={group.group}>
              <h2>{group.group}<small>{group.items[0].spot ? "连续参考" : "指数"}</small></h2>
              {group.items.map(item => {
                const q = data?.byId.get(item.id);
                return (
                  <button key={item.id} className="market-row" aria-pressed={selected.id === item.id} onClick={() => select(item)}>
                    <span>{item.name}<small>{item.code}</small></span>
                    <span>{valueOf(q?.price)}<small>{q ? quoteTime(q) : loading ? "读取中" : "暂无报价"}</small></span>
                    <em data-move={tone(q?.percent)}>{signed(q?.percent, "%")}</em>
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        <QuoteDetail
          item={selected}
          data={data}
          samples={samples?.get(selected.id)}
          onSwitch={() => list.current.scrollIntoView({ block: "start" })}
          refresh={refresh}
          onSelect={item => chooseGroup(MARKETS.find(g => g.items.includes(item)), item)}
        />
      </div>
      <footer className="market-footer">
        <span>多源行情 · 北京时间 · 报价可能延迟</span>
        <span>{data ? (stale ? "上次获取 " : "获取于 ") + quoteTime({time: data.fetchedAt}, true) : "等待报价"}</span>
      </footer>
    </div>
  );
}
