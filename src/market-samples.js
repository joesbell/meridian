import { formatDateTime } from "./feed-utils.js";

// 只记录本页看到的同一品种报价。页面休眠、暂停交易或断网后的长间隔不连线。
export function appendSample(points, quote) {
  if (!quote?.time || !Number.isFinite(quote.price)) return points;
  const label = formatDateTime(quote.time);
  if (!label) return points;
  const last = points.at(-1);
  const time = Date.parse(quote.time);
  if (last && time < last.time) return points;
  const point = { label, value: quote.price, time, source: quote.source };
  if (!last || last.source !== point.source || time - last.time > 180_000) return [point];
  // 使用报价源时间，每分钟保留最后一次看到的价格，不插值或补空档。
  if (label === last.label) return [...points.slice(0, -1), point];
  return [...points.slice(-119), point];
}

// 分钟序列更新间隔比报价长。只续接同一时段内实际采到的价格，不跨休市空档连线。
export function trackIntraday(points, samples, endStamped = false) {
  if (!points?.length || !samples?.length) return points;
  const last = points.at(-1);
  const time = Date.parse(last.label.replace(" ", "T") + ":00+08:00");
  const latest = samples.at(-1);
  // 新浪 A 股分时将正在形成的分钟标到分钟末。实时读数按实际报价分钟展示。
  if (endStamped && latest.time < time && time - latest.time <= 60_000) {
    const before = points.slice(0, -1);
    if (before.at(-1)?.label === latest.label) before.pop();
    return [...before, latest];
  }
  const recent = samples.filter(p => p.label >= last.label);
  if (!recent.length || recent[0].time - time > 180_000) return points;
  return [...(recent[0].label === last.label ? points.slice(0, -1) : points), ...recent];
}
