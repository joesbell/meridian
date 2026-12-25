import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import {
  ArrowLeft,
  ArrowUpRight,
  CaretRight,
  CircleNotch,
  GithubLogo,
  LinkSimple,
  Pulse,
  Star,
  X,
} from "@phosphor-icons/react";
import { InteractiveRobotSpline } from "./InteractiveRobotSpline";
import { AsciiSideLabel } from "./AsciiSideLabel";
import Shuffle from "./Shuffle";
import ShinyText from "./ShinyText";
import SpecularButton from "./SpecularButton";
import GooeyNav from "./GooeyNav";
import GradientText from "./GradientText";
import { MarketBoard, MarketPreview } from "./Markets";
import { useFeed } from "./useFeed";
import { useRoute, useDetail } from "./useRoute";
import { MobileHome } from "./MobileHome";
import {
  NEWS_CATEGORIES,
  REPO_PERIODS,
  articleImage,
  formatDateTime,
  formatNumber,
  latestEntry,
  onImageError,
  proxiedImage,
  sourceFavicon,
} from "./feed-utils";
import "./styles.css";
/* 移动端浅色体系必须在 styles.css 之后加载：同级选择器覆盖靠源码顺序生效 */
import "./mobile.css";

// 手机首页和直接打开的行情页无需下载 Three.js。
const ProfileCard = lazy(() => import("./ProfileCard"));
const NewsGlobe = lazy(() => import("./ProfileCard").then(module => ({ default: module.NewsGlobe })));
const MorphingCube = lazy(() => import("./ProfileCard").then(module => ({ default: module.MorphingCube })));

function Overlay({ label, className, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={label} className={className} onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <button className="overlay-close" aria-label="关闭" onClick={onClose}><X weight="bold" /></button>
      {children}
    </dialog>
  );
}

// 视口 ≤820px 切换为移动端专用页面（MobileHome），桌面端布局不变
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 820px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 820px)");
    const listener = (event) => setIsMobile(event.matches);
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, []);
  return isMobile;
}

const SIGNALS = [
  { label: "AI", x: 22, y: 30, tone: "mint" },
  { label: "CODE", x: 72, y: 24, tone: "orange" },
  { label: "MARKET", x: 62, y: 67, tone: "blue" },
  { label: "HEALTH", x: 30, y: 73, tone: "orange" },
];

function LiveClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const date = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit" }).format(now).replace("/", ".");
  const time = now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });

  return <time dateTime={now.toISOString()}>{date}<small>{time}</small></time>;
}

function AnimatedBrandMark() {
  const rootRef = useRef(null);

  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const context = gsap.context(() => {
      gsap.fromTo(
        ".brand-mark__glint",
        { xPercent: -180 },
        { xPercent: 220, duration: 1.2, ease: "power2.inOut" },
      );
    }, rootRef);
    return () => context.revert();
  }, []);

  return (
    <span ref={rootRef} className="brand-mark" aria-hidden="true">
      <span className="brand-mark__crop">
        <img className="brand-mark__glyph" src="/assets/brand/meridian-mark-header.png" alt="" />
        <i className="brand-mark__glint" />
      </span>
    </span>
  );
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);
  if (!data) throw new Error("服务未返回有效数据");
  if (!response.ok) {
    const error = new Error(data.detail || data.error || `请求失败（${response.status}）`);
    error.code = data.code || "";
    throw error;
  }
  return data;
}

function InteractiveBackdrop({ uniformGrid = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 低端机判定：CPU ≤4 核或内存 ≤4GB 直接降级；运行后采样前 120 帧均值 <30fps 再自动降级（只降不升）
    let degraded = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
    let sampled = degraded;
    let sampleFrames = 0;
    let sampleStart = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let px = width / 2;
    let py = height / 2;
    let frame = 0;
    let points = [];
    let cols = 0;
    let rows = 0;
    let spacing = degraded ? 64 : 42;
    const radius = 150;
    const maxDisplace = 24;
    const gridEase = reduced ? 1 : 0.13;
    canvas.dataset.gridMode = "convex";
    canvas.dataset.gridRadius = String(radius);
    canvas.dataset.maxDisplace = String(maxDisplace);
    const pointer = { x: px, y: py, influence: 0 };
    const pointerXTo = gsap.quickTo(pointer, "x", { duration: 0.28, ease: "power3.out" });
    const pointerYTo = gsap.quickTo(pointer, "y", { duration: 0.28, ease: "power3.out" });
    const pointerInfluenceTo = gsap.quickTo(pointer, "influence", { duration: 0.24, ease: "power2.out" });
    const motes = Array.from({ length: 70 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: Math.random() * 1.4 + 0.25,
      phase: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = degraded ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      cols = Math.ceil(width / spacing) + 3;
      rows = Math.ceil(height / spacing) + 3;
      points = new Array(cols * rows);
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < cols; column += 1) {
          const x0 = (column - 1) * spacing;
          const y0 = (row - 1) * spacing;
          points[row * cols + column] = { x0, y0, x: x0, y: y0 };
        }
      }
    };

    const degrade = () => {
      degraded = true;
      spacing = 64;
      resize();
    };

    const move = (event) => {
      px = event.clientX;
      py = event.clientY;
      pointerXTo(px);
      pointerYTo(py);
      pointerInfluenceTo(1);
      document.documentElement.style.setProperty("--pointer-x", `${(px / width - 0.5) * -18}px`);
      document.documentElement.style.setProperty("--pointer-y", `${(py / height - 0.5) * -14}px`);
    };

    const draw = (time) => {
      if (!sampled) {
        if (sampleFrames === 0) sampleStart = time;
        sampleFrames += 1;
        if (sampleFrames >= 120) {
          sampled = true;
          if (120000 / (time - sampleStart) < 30) degrade();
        }
      }
      ctx.clearRect(0, 0, width, height);
      if (!degraded) {
        const localGlow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, radius * 0.95);
        localGlow.addColorStop(0, `rgba(73, 183, 157, ${0.16 * pointer.influence})`);
        localGlow.addColorStop(0.44, `rgba(49, 88, 255, ${0.055 * pointer.influence})`);
        localGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = localGlow;
        ctx.fillRect(pointer.x - radius, pointer.y - radius, radius * 2, radius * 2);
      }

      for (let index = 0; index < points.length; index += 1) {
        const point = points[index];
        let targetX = point.x0;
        let targetY = point.y0;
        if (pointer.influence > 0.001) {
          const dx = point.x0 - pointer.x;
          const dy = point.y0 - pointer.y;
          const distance = Math.hypot(dx, dy);
          if (distance < radius) {
            const force = 1 - distance / radius;
            const push = force * force * maxDisplace * pointer.influence;
            const inverse = distance > 0.001 ? 1 / distance : 0;
            targetX += dx * inverse * push;
            targetY += dy * inverse * push;
          }
        }
        point.x += (targetX - point.x) * gridEase;
        point.y += (targetY - point.y) * gridEase;
      }

      const pointAlpha = (point) => {
        let alpha = 0.21;
        if (!uniformGrid) {
          const horizontalDistance = Math.abs(point.x0 - width / 2) / Math.max(1, width / 2);
          const centerLight = Math.pow(Math.max(0, 1 - horizontalDistance), 1.2);
          alpha = 0.1 + centerLight * 0.11;
        }
        if (pointer.influence > 0.001) {
          const distance = Math.hypot(point.x0 - pointer.x, point.y0 - pointer.y);
          if (distance < radius) alpha += (1 - distance / radius) * 0.44 * pointer.influence;
        }
        return alpha;
      };

      const drawGridLine = (start, end) => {
        const alpha = (pointAlpha(start) + pointAlpha(end)) * 0.5;
        ctx.strokeStyle = alpha > 0.2
          ? `rgba(139, 255, 224, ${Math.min(alpha, 0.68)})`
          : `rgba(88, 190, 169, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
      };

      ctx.lineWidth = 1;
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < cols; column += 1) {
          const point = points[row * cols + column];
          if (column < cols - 1) drawGridLine(point, points[row * cols + column + 1]);
          if (row < rows - 1) drawGridLine(point, points[(row + 1) * cols + column]);
        }
      }

      const moteCount = degraded ? 28 : motes.length;
      for (let index = 0; index < moteCount; index += 1) {
        const mote = motes[index];
        ctx.globalAlpha = 0.12 + Math.sin(time * 0.0015 + mote.phase) * 0.08;
        ctx.fillStyle = "#8affdf";
        ctx.beginPath();
        ctx.arc(mote.x * width + (px / width - 0.5) * -9, mote.y * height, mote.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      frame = window.requestAnimationFrame(draw);
    };

    const leave = () => {
      pointerInfluenceTo(0);
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    frame = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      pointerXTo.tween?.kill();
      pointerYTo.tween?.kill();
      pointerInfluenceTo.tween?.kill();
    };
  }, [uniformGrid]);

  return (
    <div className={`ambient${uniformGrid ? " ambient--uniform" : ""}`} aria-hidden="true">
      <div className="ambient__grid" />
      <canvas ref={canvasRef} className="ambient__canvas" />
      <AsciiSideLabel text="NEWS" side="left" />
      <AsciiSideLabel text="CODING" side="right" />
    </div>
  );
}


function RailHeader({ code, title, meta, visual }) {
  return (
    <header className="rail-header">
      <div>
        <span className="eyebrow">
          <i />
          <Shuffle
            text={code}
            tag="span"
            className="eyebrow-shuffle"
            shuffleDirection="right"
            duration={0.4}
            animationMode="evenodd"
            shuffleTimes={1}
            ease="power3.out"
            stagger={0.045}
            scrambleCharset="SIGNALINTELDAILYOPENSOURCE0123456789"
            triggerOnHover
            respectReducedMotion
            loop
            loopDelay={2}
          />
        </span>
        <h2 className="rail-title-static">{title}</h2>
      </div>
      <Suspense fallback={null}>
        {visual === "news" && <NewsGlobe />}
        {visual === "github" && <MorphingCube className="rail-header__canvas" flatten color={0x7fffd8} />}
      </Suspense>
      <time>{meta}</time>
    </header>
  );
}

function NewsCard({ item, index, onOpen }) {
  return (
    <button className="news-card spotlight-card" data-effect="reactbits-spotlight-card" onClick={() => onOpen(item)}>
      <span className="news-card__index">{String(index + 1).padStart(2, "0")}</span>
      <span className="news-card__visual">
        <img src={articleImage(item)} alt="" loading={index > 3 ? "lazy" : "eager"} onError={(event) => onImageError(item, event)} />
        <span>{item.lens || "重要新闻"}</span>
      </span>
      <span className="news-card__copy">
        <small>{item.category} · {item.source}</small>
        <strong>{item.title}</strong>
        {item.summary !== item.title && <span>{item.summary}</span>}
        <em>{formatDateTime(item.publishedAt)} <CaretRight weight="bold" /></em>
      </span>
    </button>
  );
}

function RepoCard({ item, onOpen }) {
  return (
    <button className="repo-card border-glow-card" data-effect="reactbits-border-glow" onClick={() => onOpen(item)}>
      <span className="repo-card__rank">{String(item.rank).padStart(2, "0")}</span>
      <span className="repo-card__mark"><GithubLogo weight="fill" /></span>
      <span className="repo-card__copy">
        <strong>{item.name}</strong>
        <span>{item.description || "原仓库未提供项目简介。"}</span>
        <small><i /> {item.language}</small>
      </span>
      <span className="repo-card__metric">
        <b><Star weight="fill" /> {formatNumber(item.totalStars)}</b>
        <em>+{formatNumber(item.periodGrowth)}</em>
      </span>
    </button>
  );
}

function LiveError({ title, detail, onRetry }) {
  return (
    <div className="live-error">
      <Pulse weight="fill" />
      <b>{title}</b>
      <span>{detail}</span>
      <button onClick={onRetry}>重试</button>
    </div>
  );
}

function RadarStage({ paused, onMarkets }) {
  const rootRef = useRef(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || paused) return undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const context = gsap.context(() => {
      if (!reduced) {
        gsap.to(".radar__sweep", { rotate: 360, duration: 7.5, repeat: -1, ease: "none" });
        gsap.to(".radar__ring--pulse", { scale: 1.08, opacity: 0.08, duration: 2.4, repeat: -1, yoyo: true, ease: "sine.inOut" });
        gsap.to(".signal", { scale: 1.35, duration: 0.7, repeat: -1, yoyo: true, stagger: 0.22, ease: "sine.inOut" });
      }
    }, root);
    return () => context.revert();
  }, [paused]);

  return (
    <section className="center-stage" ref={rootRef}>
      {!paused && <MarketPreview onOpen={onMarkets} />}
      <div className="radar" aria-label="信息雷达动画">
        <div className="radar__ring radar__ring--outer" />
        <div className="radar__ring radar__ring--middle" />
        <div className="radar__ring radar__ring--inner radar__ring--pulse" />
        <div className="radar__cross radar__cross--x" />
        <div className="radar__cross radar__cross--y" />
        <div className="radar__sweep" />
        <div className="radar__origin"><Pulse weight="fill" /></div>
        {SIGNALS.map((signal) => (
          <span key={signal.label} className={`radar__signal radar__signal--${signal.tone}`} style={{ left: `${signal.x}%`, top: `${signal.y}%` }}>
            <i className="signal" />
            <b>{signal.label}</b>
          </span>
        ))}
        <span className="radar__scale radar__scale--a">030°</span>
        <span className="radar__scale radar__scale--b">120°</span>
        <span className="radar__scale radar__scale--c">240°</span>
      </div>

      <InteractiveRobotSpline paused={paused} />
    </section>
  );
}

function Detail({ item, type, onBack, prefetched }) {
  const isNews = type === "news";
  const [content, setContent] = useState(prefetched || null);
  const [state, setState] = useState({ loading: !prefetched, error: "" });
  const [attempt, setAttempt] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const cardFrameRef = useRef(null);
  // 与列表卡片保持一致：优先用抓取时确定的封面图，详情接口的图只做兜底
  const detailImage = isNews ? proxiedImage(item.image || content?.image || sourceFavicon(item.url), item.url) : "";

  useEffect(() => {
    // 滚动分页接口已内联返回摘要详情 → 直接用缓存，不再请求
    if (prefetched) {
      setContent(prefetched);
      setState({ loading: false, error: "" });
      return undefined;
    }
    let cancelled = false;
    setState({ loading: true, error: "" });
    setContent(null);
    const endpoint = isNews ? "/api/article" : "/api/repo";
    fetchJson(`${endpoint}?url=${encodeURIComponent(item.url)}`)
      .then((data) => {
        if (!cancelled) {
          setContent(data);
          setState({ loading: false, error: "" });
        }
      })
      .catch((error) => !cancelled && setState({ loading: false, error: error.message }));
    return () => {
      cancelled = true;
    };
  }, [isNews, item.url, prefetched, attempt]);

  const moveSpotlight = (event) => {
    const frame = cardFrameRef.current;
    const card = frame?.querySelector(".detail-card");
    if (!frame || !card) return;
    const rect = card.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const angle = Math.atan2(y - rect.height / 2, x - rect.width / 2) * (180 / Math.PI) + 90;
    card.style.setProperty("--spot-x", `${x}px`);
    card.style.setProperty("--spot-y", `${y}px`);
    card.style.setProperty("--spot-opacity", "0.88");
    frame.style.setProperty("--glow-angle", `${angle}deg`);
    frame.style.setProperty("--glow-opacity", "0.94");
  };

  const leaveSpotlight = () => {
    const frame = cardFrameRef.current;
    const card = frame?.querySelector(".detail-card");
    card?.style.setProperty("--spot-opacity", "0.24");
    frame?.style.setProperty("--glow-opacity", "0.58");
  };

  return (
    <main className="detail-page">
      <div className="detail-toolbar">
        <SpecularButton
          size="sm"
          radius={5}
          tint="#0b0e0d"
          tintOpacity={0.9}
          blur={3}
          textColor="#d9f7ee"
          lineColor="#7dffd9"
          baseColor="#394740"
          intensity={1.35}
          shineSize={16}
          shineFade={48}
          thickness={1.15}
          speed={0.4}
          followMouse
          proximity={220}
          autoAnimate={false}
          className="back-button"
          onClick={onBack}
        >
          <ArrowLeft weight="bold" />
          <span>返回</span>
        </SpecularButton>
      </div>
      <div
        ref={cardFrameRef}
        className="detail-card-frame border-glow-card"
        onPointerMove={moveSpotlight}
        onPointerLeave={leaveSpotlight}
      >
        <article className="detail-card spotlight-card">
          <div className="detail-card__topline">
            <span className="eyebrow"><i /> {isNews ? `${item.category} / ${item.source}` : "GITHUB TRENDING"}</span>
            <a className="source-link" href={item.url} target="_blank" rel="noreferrer">核验原始来源 <ArrowUpRight weight="bold" /></a>
          </div>
          <h1>{isNews ? content?.title || item.title : item.name}</h1>
          {isNews && formatDateTime(item.publishedAt) && (
            <p className="detail-meta">发布于 {formatDateTime(item.publishedAt)}</p>
          )}
          {isNews && (item.image || content?.image) && (
            <img src={detailImage} alt="放大文章配图" role="button" tabIndex={0}
              onClick={() => setZoomed(true)}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setZoomed(true);
                }
              }}
              onError={event => { event.currentTarget.hidden = true; }} />
          )}
          {!isNews && <p className="detail-card__lead">{item.description}</p>}
          {state.loading && <div className="detail-state"><CircleNotch className="spin" /> 正在从数据库读取…</div>}
          {state.error && <LiveError title={isNews ? "原文暂不可读" : "README 暂不可读"} detail={state.error} onRetry={() => setAttempt(n => n + 1)} />}
          {content?.paragraphs?.length > 0 && <div className="article-body">{content.paragraphs.map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 16)}`}>{paragraph}</p>)}</div>}
          {!isNews && <dl className="repo-stats"><div><dt>总 Star</dt><dd>{formatNumber(item.totalStars)}</dd></div><div><dt>今日增长</dt><dd>{formatNumber(item.growth?.daily)}</dd></div><div><dt>本周增长</dt><dd>{formatNumber(item.growth?.weekly)}</dd></div><div><dt>本月增长</dt><dd>{formatNumber(item.growth?.monthly)}</dd></div></dl>}
          {content?.blocks?.length > 0 && (
            <div className="readme-body">
              {content.blocks.map((block, index) => {
                if (block.type === "heading") return <h2 key={`${index}-${block.text.slice(0, 16)}`}>{block.text}</h2>;
                if (block.type === "code") return <pre key={`${index}-${block.text.slice(0, 16)}`}><code>{block.text}</code></pre>;
                if (block.type === "list") return <p className="readme-body__list" key={`${index}-${block.text.slice(0, 16)}`}>{block.text}</p>;
                return <p key={`${index}-${block.text.slice(0, 16)}`}>{block.text}</p>;
              })}
            </div>
          )}
          <p className="detail-note">
            {isNews
              ? `来源：${item.source}。数据来自定时抓取批次，详情由大模型理解原文后生成中文要点摘要。`
              : "榜单来自 GitHub Trending；详情由大模型理解对应仓库 README 后生成中文要点摘要。"}
            {content?.translationProvider ? ` 当前引擎：${content.translationProvider}。` : ""}
          </p>
        </article>
      </div>
      {zoomed && detailImage && (
        <Overlay className="image-lightbox" label="文章配图" onClose={() => setZoomed(false)}>
          <img src={detailImage} alt={item.title} onClick={() => setZoomed(false)} />
        </Overlay>
      )}
    </main>
  );
}

export function App() {
  const { path, navigate, goHome } = useRoute();
  const markets = path === "/markets" || path === "/markets/";
  const isMobile = useIsMobile();
  const [showProfile, setShowProfile] = useState(false);

  // 数据状态：feed 包含所有分类新闻 + GitHub 三周期仓库
  const { feed, loading, error, retry } = useFeed(!markets);
  const [activeCategory, setActiveCategory] = useState(() => NEWS_CATEGORIES.includes(history.state?.category) ? history.state.category : NEWS_CATEGORIES[0]);
  const [repoPeriod, setRepoPeriod] = useState(() => REPO_PERIODS.find(period => period.value === history.state?.period)?.value || REPO_PERIODS[0].value);
  const openNews = record => navigate(`/news/${encodeURIComponent(record.id)}`, { category: activeCategory });
  const openRepo = record => navigate(`/repo/${encodeURIComponent(record.id)}`, { period: repoPeriod });
  const shellRef = useRef(null);
  // 滚动分页：每个分类独立的追加条目/游标/加载状态（切换分类不丢失）
  const [pagedNews, setPagedNews] = useState({});
  const pagedNewsRef = useRef(pagedNews);
  pagedNewsRef.current = pagedNews;
  // 分页接口内联返回的中文摘要详情缓存：详情页秒开，/api/article 兜底
  const detailCacheRef = useRef({});

  // 只在首屏游标就绪后翻页。失败后停止自动加载，直到用户重试。
  const loadMoreNews = async (category, manual = false) => {
    const cursor = feed.newsCursors?.[category];
    if (!cursor) return;
    const state = pagedNewsRef.current[category] || { items: [], cursor };
    if (state.loading || state.exhausted || (state.error && !manual)) return;
    const loadingState = { ...state, loading: true, error: false };
    setPagedNews((prev) => ({ ...prev, [category]: loadingState }));
    pagedNewsRef.current = { ...pagedNewsRef.current, [category]: loadingState };
    try {
      const query = state.cursor ? `&cursor=${encodeURIComponent(state.cursor)}` : "";
      const data = await fetchJson(`/api/news/page?category=${encodeURIComponent(category)}${query}`, { signal: AbortSignal.timeout(12000) });
      if (!Array.isArray(data.items)) throw new Error("新闻分页异常");
      Object.assign(detailCacheRef.current, data.details || {});
      const existing = new Set(state.items.map((item) => item.id));
      const fresh = (data.items || []).filter((item) => !existing.has(item.id));
      const next = {
        items: [...state.items, ...fresh],
        cursor: data.nextCursor || state.cursor,
        exhausted: Boolean(data.exhausted) || fresh.length === 0,
        loading: false,
      };
      setPagedNews((prev) => ({ ...prev, [category]: next }));
      pagedNewsRef.current = { ...pagedNewsRef.current, [category]: next };
    } catch {
      const reset = { ...state, loading: false, error: true };
      setPagedNews((prev) => ({ ...prev, [category]: reset }));
      pagedNewsRef.current = { ...pagedNewsRef.current, [category]: reset };
    }
  };

  // 新闻列表滚动：距底部 200px 内触发下一页请求
  const handleNewsScroll = (event) => {
    const el = event.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 200) {
      loadMoreNews(activeCategory);
    }
  };

  useLayoutEffect(() => {
    // 移动端页面（MobileHome）有自己的入场动画，跳过桌面端编排
    if (isMobile || markets || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const context = gsap.context(() => {
      const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });
      timeline
        .from(".masthead > *", { y: -16, opacity: 0, duration: 0.55, stagger: 0.06 })
        .from(".rail--news", { x: -40, opacity: 0, duration: 0.7 }, "-=.25")
        .from(".rail--github", { x: 40, opacity: 0, duration: 0.7 }, "<")
        .from(".center-stage", { scale: 0.96, opacity: 0, duration: 0.85 }, "-=.5");
    }, shellRef);
    return () => context.revert();
  }, [isMobile, markets]);

  // 所有新闻的扁平查找表（用于详情页查找）：首屏 10 条 + 滚动分页追加的条目，按 id 去重
  const allNews = useMemo(() => {
    const seen = new Set();
    const items = [];
    for (const cat of Object.keys(feed.news || {})) {
      for (const item of [...(feed.news[cat] || []), ...(pagedNews[cat]?.items || [])]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      }
    }
    return items;
  }, [feed, pagedNews]);

  const githubRepos = feed.github?.[repoPeriod] || [];
  // 所有周期的仓库合集（用于详情页查找）
  const allRepos = useMemo(
    () => REPO_PERIODS.flatMap((p) => feed.github?.[p.value] || []),
    [feed],
  );
  // 当前分类的完整列表：首屏 + 分页追加（去重）
  const activeNews = useMemo(() => {
    const seen = new Set();
    const merged = [];
    for (const item of [...(feed.news?.[activeCategory] || []), ...(pagedNews[activeCategory]?.items || [])]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }, [feed, pagedNews, activeCategory]);
  const activePaging = pagedNews[activeCategory];

  // 卡片交互效果
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return undefined;
    const tiltedCards = shellRef.current?.querySelectorAll(".tilted-card") || [];
    const spotlightCards = shellRef.current?.querySelectorAll(".spotlight-card") || [];
    const glowCards = shellRef.current?.querySelectorAll(".border-glow-card") || [];
    const cleanups = [];
    tiltedCards.forEach((card) => {
      const rotateX = gsap.quickTo(card, "rotationX", { duration: 0.42, ease: "power3.out" });
      const rotateY = gsap.quickTo(card, "rotationY", { duration: 0.42, ease: "power3.out" });
      const scaleX = gsap.quickTo(card, "scaleX", { duration: 0.42, ease: "power3.out" });
      const scaleY = gsap.quickTo(card, "scaleY", { duration: 0.42, ease: "power3.out" });
      const move = (event) => {
        const rect = card.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        rotateX((y / rect.height - 0.5) * -10);
        rotateY((x / rect.width - 0.5) * 12);
        scaleX(1.018);
        scaleY(1.018);
        card.style.setProperty("--tilt-x", `${x}px`);
        card.style.setProperty("--tilt-y", `${y}px`);
        card.style.setProperty("--tilt-glare", "1");
      };
      const leave = () => {
        rotateX(0);
        rotateY(0);
        scaleX(1);
        scaleY(1);
        card.style.setProperty("--tilt-glare", "0");
      };
      card.addEventListener("pointermove", move);
      card.addEventListener("pointerleave", leave);
      cleanups.push(() => {
        card.removeEventListener("pointermove", move);
        card.removeEventListener("pointerleave", leave);
        rotateX.tween?.kill();
        rotateY.tween?.kill();
        scaleX.tween?.kill();
        scaleY.tween?.kill();
      });
    });
    spotlightCards.forEach((card) => {
      const move = (event) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
        card.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
        card.style.setProperty("--spot-opacity", "0.86");
      };
      const leave = () => card.style.setProperty("--spot-opacity", "0");
      card.addEventListener("pointermove", move);
      card.addEventListener("pointerleave", leave);
      cleanups.push(() => {
        card.removeEventListener("pointermove", move);
        card.removeEventListener("pointerleave", leave);
      });
    });
    glowCards.forEach((card) => {
      const move = (event) => {
        const rect = card.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const dx = x - rect.width / 2;
        const dy = y - rect.height / 2;
        const angle = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
        const edgeX = Math.abs(dx) / Math.max(1, rect.width / 2);
        const edgeY = Math.abs(dy) / Math.max(1, rect.height / 2);
        const edge = Math.max(edgeX, edgeY);
        card.style.setProperty("--glow-angle", `${angle}deg`);
        card.style.setProperty("--glow-edge", String(edge));
        card.style.setProperty("--glow-opacity", String(0.28 + Math.min(1, edge) * 0.62));
        card.classList.add("is-pointer-active");
      };
      const leave = () => {
        card.style.setProperty("--glow-edge", "0.22");
        card.style.setProperty("--glow-opacity", "0.42");
        card.classList.remove("is-pointer-active");
      };
      card.addEventListener("pointermove", move);
      card.addEventListener("pointerleave", leave);
      cleanups.push(() => {
        card.removeEventListener("pointermove", move);
        card.removeEventListener("pointerleave", leave);
        card.classList.remove("is-pointer-active");
      });
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [activeNews, githubRepos, isMobile, markets]);

  const detail = useDetail(path, allNews, allRepos);
  const detailItem = detail?.item;
  const waiting = loading || (!feed.available && feed.scraping);
  const emptyState = (title) => waiting
    ? <div className="paging-hint" role="status">正在同步{title}…</div>
    : <LiveError title={title + "暂不可用"} detail={error || "暂无收录内容，请稍后再试。"} onRetry={retry} />;

  return (
    <>
      {/* 移动端不挂指针交互画布：触屏无指针跟随场景，省一路 rAF */}
      {!isMobile && !markets && <InteractiveBackdrop uniformGrid={Boolean(detail)} />}
      {/* 首页常驻挂载：进入详情页只 hidden 不卸载，返回时机器人/列表/滚动位置全部保留 */}
      <div hidden={Boolean(detail) || (!isMobile && markets)}>
        {isMobile ? (
          <MobileHome
            feed={feed}
            waiting={waiting}
            visible={!detail}
            markets={markets}
            onMarkets={() => navigate("/markets")}
            onExitMarkets={goHome}
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            repoPeriod={repoPeriod}
            onSelectPeriod={setRepoPeriod}
            news={activeNews}
            paging={activePaging}
            repos={githubRepos}
            error={error}
            onRetry={retry}
            onLoadMore={(manual) => loadMoreNews(activeCategory, manual)}
            onOpenNews={openNews}
            onOpenRepo={openRepo}
            onShowProfile={() => setShowProfile(true)}
          />
        ) : (
        <main className="site-shell" ref={shellRef}>
        <header className="masthead">
          <div className="brand">
            <AnimatedBrandMark />
            <ShinyText
              text="Meridian"
              className="brand__shiny"
              speed={2.4}
              color="#aab4b0"
              shineColor="#ffffff"
              spread={118}
              direction="left"
            />
            <span className="brand__cn">子午视界</span>
          </div>
          <div className="masthead__signal">
            <GradientText
              className="masthead__gradient"
              colors={["#5227FF", "#FF9FFC", "#B497CF"]}
              animationSpeed={8}
              direction="horizontal"
              yoyo
            >
              好奇为眼，真实为岸，此刻为帆
            </GradientText>
          </div>
          <div className="masthead__actions">
            <a
              className="masthead__github"
              href="https://github.com/joesbell/meridian"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub 仓库"
              title="GitHub · joesbell/meridian"
            >
              <GithubLogo weight="bold" />
              <span>GitHub</span>
            </a>
            <LiveClock />
          </div>
        </header>

        <section className="control-grid">
          <aside className="rail rail--news">
            <RailHeader
              code="DAILY INTEL"
              title="今日简报"
              meta={`数据更新时间：${latestEntry(activeNews) || "—"}`}
              visual={detail || markets ? null : "news"}
            />
            <div className="category-tabs">
              <GooeyNav
                items={NEWS_CATEGORIES.map((cat) => ({ label: cat, value: cat }))}
                initialActiveIndex={NEWS_CATEGORIES.indexOf(activeCategory)}
                onSelect={(item) => setActiveCategory(item.value)}
                label="新闻分类"
              />
            </div>
            <div key={activeCategory} className="rail__scroll news-stack" onScroll={handleNewsScroll}>
              {activeNews.map((item, index) => (
                <NewsCard key={item.id} item={item} index={index} onOpen={openNews} />
              ))}
              {activePaging?.loading && (
                <div className="paging-hint"><CircleNotch className="spin" weight="bold" /> 正在加载更多…</div>
              )}
              {activePaging?.exhausted && activeNews.length > 0 && (
                <div className="paging-hint">已加载该分类全部内容</div>
              )}
              {activePaging?.error && <LiveError title="加载更多失败" detail="已保留当前列表。" onRetry={() => loadMoreNews(activeCategory, true)} />}
              {activeNews.length === 0 ? emptyState("新闻") : error && <LiveError title="新闻同步失败" detail={error} onRetry={retry} />}
            </div>
          </aside>

          <RadarStage paused={Boolean(detail) || markets} onMarkets={() => navigate("/markets")} />

          <aside className="rail rail--github">
            <RailHeader
              code="OPEN SOURCE"
              title="GitHub 热榜"
              meta={`${latestEntry(githubRepos) || "—"} · TOP ${githubRepos.length || "—"}`}
              visual={detail || markets ? null : "github"}
            />
            <div className="category-tabs">
              <GooeyNav
                items={REPO_PERIODS}
                initialActiveIndex={REPO_PERIODS.findIndex((p) => p.value === repoPeriod)}
                onSelect={(item) => setRepoPeriod(item.value)}
                label="GitHub 热榜周期"
              />
            </div>
            <div key={repoPeriod} className="rail__scroll repo-stack">
              {githubRepos.map((item) => (
                <RepoCard key={item.id} item={item} onOpen={openRepo} />
              ))}
              {githubRepos.length === 0 ? emptyState("GitHub 热榜") : error && <LiveError title="榜单同步失败" detail={error} onRetry={retry} />}
            </div>
          </aside>
        </section>

        <footer className="site-footer">
          <span><Pulse weight="fill" /> 每日 02:00 / 10:00 / 18:00 自动同步</span>
          <button
            type="button"
            className="site-footer__author"
            aria-label="打开 JASON 个人名片"
            onClick={() => setShowProfile(true)}
          >
            <Shuffle text="Visit The Author" className="site-footer__author-shuffle" />
            <LinkSimple weight="bold" />
          </button>
        </footer>
      </main>
        )}
      </div>
      {!isMobile && markets && <main><MarketBoard onBack={goHome} /></main>}
      {detail && !detailItem && (
        <main className="detail-missing" role="status">
          <p>{detail.error || "正在读取内容…"}</p>
          {detail.error && detail.retry && <button onClick={detail.retry}>重试</button>}
          <button onClick={goHome}>返回首页</button>
        </main>
      )}
      {detailItem && (
        <Detail
          item={detail.item}
          type={detail.type}
          prefetched={detailCacheRef.current[detail.item.url]}
          onBack={goHome}
        />
      )}
      {showProfile && (
        <Overlay className="profile-overlay" label="个人名片" onClose={() => setShowProfile(false)}>
          <div className="profile-overlay__card">
            <Suspense fallback={null}>
              <ProfileCard
                avatarUrl="/assets/profile/jason-jiang-night-portrait.jpg"
                name="JASON.姜森"
                title="AI.AGENT Engineer"
                email="joesebll@163.com"
              />
            </Suspense>
          </div>
        </Overlay>
      )}
    </>
  );
}
