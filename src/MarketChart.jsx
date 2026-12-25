import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MARKET_RANGES } from "../shared/market-ranges";
import "./MarketChart.css";

function pointLabel(label, resolution) {
  if (resolution === "quarter") return label.slice(0, 4) + " Q" + Math.ceil(Number(label.slice(5, 7)) / 3);
  return resolution === "month" ? label.slice(0, 7) : label;
}

const price = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

function makePlot(points, range, width, height, resolution) {
  if (!points.length || !width || !height) return null;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = Math.max((high - low) * 0.08, 0.03);
  const span = high - low + 2 * pad;
  const top = 10;
  const bottom = height - 24;
  const left = 5;
  const right = Math.max(left + 1, width - 14 - price.format(high + pad).length * 7);
  const last = points.length - 1;
  // 按交易采样点等距排列，午休和周末不占横轴宽度。
  const x = (i) => left + (right - left) * (last ? i / last : 0.5);
  const y = (value) => top + (bottom - top) * (high + pad - value) / span;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join("");

  const rows = clamp(Math.floor(height / 55), 2, 5);
  const ticks = Array.from({ length: rows + 1 }, (_, i) => {
    const value = high + pad - span * i / rows;
    return { y: y(value), text: price.format(value) };
  });
  const count = Math.min(points.length, clamp(Math.floor((right - left - 24) / 65) + 1, 2, 7));
  const dates = Array.from({ length: count }, (_, i) => {
    const index = count === 1 ? 0 : Math.round(i * last / (count - 1));
    const label = points[index].label;
    let text = label.slice(5).replace("-", "/");
    if (range === "day") text = label.slice(11);
    else if (resolution === "quarter") text = pointLabel(label, resolution);
    else if (range !== "month") text = label.slice(0, 7).replace("-", "/");
    return { x: x(index), text };
  });
  return { x, y, line, top, bottom, left, right, last, dates, ticks };
}

export function MarketChart({ points, range, name, resolution }) {
  const container = useRef(null);
  const fillId = useId();
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [selected, setSelected] = useState(null);
  const plot = useMemo(() => makePlot(points, range, width, height, resolution), [points, range, width, height, resolution]);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => setSelected(null), [name, range]);

  if (!plot) return <div ref={container} className="market-chart" />;
  const { x, y, line, top, bottom, left, right, last, dates, ticks } = plot;
  const index = Math.min(selected ?? last, last);
  const point = points[index];
  const label = pointLabel(point.label, resolution);
  const cx = x(index);
  const cy = y(point.value);
  const tipWidth = range === "day" ? 126 : 102;
  const tipX = clamp(cx - tipWidth / 2, 0, right - tipWidth);
  const tipY = cy < (top + bottom) / 2 ? bottom - 46 : top;

  function inspect(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = (event.clientX - rect.left) * width / rect.width;
    setSelected(clamp(Math.round((localX - left) / (right - left) * last), 0, last));
  }

  function handleKey(event) {
    const positions = {
      ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, ArrowDown: index - 1,
      Home: 0, End: last,
    };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    setSelected(clamp(positions[event.key], 0, last));
  }

  return (
    <div
      ref={container}
      className="market-chart"
      role="slider"
      tabIndex={0}
      aria-label={`${name}${MARKET_RANGES.get(range)}走势，使用左右方向键查看报价`}
      aria-valuemin={1}
      aria-valuemax={points.length}
      aria-valuenow={index + 1}
      aria-valuetext={`${label}，${price.format(point.value)}`}
      onFocus={() => setSelected((n) => n ?? last)}
      onBlur={() => setSelected(null)}
      onKeyDown={handleKey}
      onPointerDown={inspect}
      onPointerMove={inspect}
      onPointerCancel={() => setSelected(null)}
      onPointerLeave={(e) => { if (e.pointerType !== "touch") setSelected(null); }}
    >
      <svg width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor="var(--chart-color)" stopOpacity=".24" />
            <stop offset="100%" stopColor="var(--chart-color)" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {ticks.map((tick, i) => (
          <g key={i}>
            <line x1={left} x2={right} y1={tick.y} y2={tick.y} stroke="var(--line-soft)" />
            <text x={width - 2} y={tick.y + 4} textAnchor="end">{tick.text}</text>
          </g>
        ))}
        {dates.map((date, i) => (
          <g key={i}>
            <line x1={date.x} x2={date.x} y1={top} y2={bottom} stroke="var(--line-soft)" strokeDasharray="3 4" />
            <text x={clamp(date.x, 25, right)} y={height - 4} textAnchor="middle">{date.text}</text>
          </g>
        ))}
        <path d={`${line}V${bottom}H${x(0)}Z`} fill={`url(#${fillId})`} />
        <path d={line} fill="none" stroke="var(--chart-color)" strokeWidth="1.8" strokeLinejoin="round" />
        {range === "day" && (
          <circle key={points[last].value} className="market-chart__update" cx={x(last)} cy={y(points[last].value)} r="8" fill="var(--chart-color)" />
        )}
        <circle cx={x(last)} cy={y(points[last].value)} r="3.3" fill="var(--chart-color)" />
        {selected !== null && (
          <>
            <path d={`M${cx} ${top}V${bottom} M${left} ${cy}H${right}`} stroke="var(--muted)" strokeDasharray="4 3" />
            <circle cx={cx} cy={cy} r="4" fill="var(--chart-color)" stroke="var(--panel)" strokeWidth="2" />
            <g transform={`translate(${tipX} ${tipY})`}>
              <rect width={tipWidth} height="46" rx="5" fill="var(--graphite)" stroke="var(--line)" />
              <text x="10" y="16">{label}</text>
              <text x="10" y="35" fill="var(--ink)" fontSize="14" fontWeight="600">{price.format(point.value)}</text>
            </g>
          </>
        )}
      </svg>
    </div>
  );
}
