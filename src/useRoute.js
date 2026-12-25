import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function useRoute() {
  const [path, setPath] = useState(() => location.pathname);
  const scroll = useRef(0);
  const origin = useRef(null);
  useEffect(() => {
    function onPop() {
      scroll.current = history.state?.meridianScroll || 0;
      setPath(location.pathname);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useLayoutEffect(() => {
    if (path === "/") origin.current?.focus({ preventScroll: true });
    window.scrollTo(0, scroll.current);
  }, [path]);

  function navigate(to, state = {}) {
    if (to === path) return;
    origin.current = document.activeElement;
    history.replaceState({ ...history.state, meridianScroll: window.scrollY }, "");
    history.pushState({ ...state, fromHome: path === "/" }, "", to);
    scroll.current = 0;
    setPath(to);
  }
  function goHome() {
    if (history.state?.fromHome) history.back();
    else {
      history.replaceState({}, "", "/");
      scroll.current = 0;
      setPath("/");
    }
  }
  return { path, navigate, goHome };
}

// 列表正常打开详情时直接复用内存数据。深链接和翻页后的刷新从数据库补读。
export function useDetail(path, news, repos) {
  const [type, rawId] = path.split("/").filter(Boolean);
  const isDetail = type === "news" || type === "repo";
  let id;
  try {
    id = decodeURIComponent(rawId || "");
  } catch {
    id = "";
  }
  const local = isDetail && (type === "news" ? news : repos).find(item => item.id === id);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isDetail || local || !id) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    let active = true;
    const params = new URLSearchParams({ type, id });
    fetch("/api/item?" + params, { signal: controller.signal })
      .then(async res => {
        const item = await res.json();
        if (!res.ok || item.id !== id) throw new Error(item.error || "内容暂不可用");
        if (active) setResult({ path, item });
      })
      .catch(error => {
        if (active) setResult({ path, error: error.name === "Error" ? error.message : "内容暂不可用，请稍后重试" });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [isDetail, path, type, id, local, attempt]);

  if (!isDetail) return null;
  if (!id) return { error: "详情链接无效" };
  if (local) return { type, item: local };
  const retry = () => {
    setResult(null);
    setAttempt(n => n + 1);
  };
  return { type, retry, ...(result?.path === path ? result : {}) };
}
