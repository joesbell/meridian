import { useCallback, useEffect, useRef, useState } from "react";

const EMPTY_FEED = { available: false, news: {}, github: {}, timeLabel: null, updatedAt: null };
const REQUEST_TIMEOUT = 12_000;
const REFRESH_INTERVAL = 5 * 60_000;

function isValidFeed(data) {
  const groups = [data?.news, data?.github];
  if (groups.some((group) => !group || typeof group !== "object" || Array.isArray(group))) return false;
  const lists = groups.flatMap(Object.values);
  return lists.every((list) => Array.isArray(list) && list.every((item) => item?.id != null))
    && lists.some((list) => list.length > 0);
}

async function fetchFeed(signal) {
  const response = await fetch("/api/feed", { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`暂时无法读取简报与热榜（${response.status}）`);
  const data = await response.json().catch(() => null);
  if (data?.available === false) return { ...EMPTY_FEED, scraping: Boolean(data.scraping) };
  if (data?.available !== true || !isValidFeed(data)) {
    throw new Error("简报与热榜数据格式异常");
  }
  return data;
}

export function useFeed(enabled) {
  const [feed, setFeed] = useState(EMPTY_FEED);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refreshRef = useRef(null);
  const retry = useCallback(() => refreshRef.current?.(true), []);

  const cached = useRef(EMPTY_FEED);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let request = null;
    let timer;
    let nextCheck = 0;
    let failures = 0;

    // 按上次请求的完成时间安排下一次，后台标签页暂停轮询。
    function schedule() {
      clearTimeout(timer);
      if (disposed || document.hidden || request) return;
      timer = setTimeout(load, Math.max(0, nextCheck - Date.now()));
    }

    async function load(manual = false) {
      if (disposed || document.hidden || request) return;
      clearTimeout(timer);
      if (manual && !cached.current.available) setLoading(true);
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
      let delay = REFRESH_INTERVAL;
      try {
        const data = await fetchFeed(controller.signal);
        if (disposed) return;
        failures = 0;
        if (data.scraping) delay = data.available ? 60_000 : 10_000;
        else if (!data.available) delay = 60_000;

        // 后台换批次时可能暂时返回空库，保留最后一份可用数据。
        if (!data.available && cached.current.available) {
          setError("暂未获取到新数据，已保留上次内容");
        } else {
          setError("");
          if (!data.updatedAt || data.updatedAt !== cached.current.updatedAt || data.scraping !== cached.current.scraping) {
            cached.current = data;
            setFeed(data);
          }
        }
      } catch (err) {
        if (disposed) return;
        delay = Math.min(10_000 * 2 ** failures, REFRESH_INTERVAL);
        failures += 1;
        if (controller.signal.aborted) setError("读取简报与热榜超时");
        else setError(err instanceof TypeError ? "网络连接异常，请稍后重试" : err.message);
      } finally {
        clearTimeout(timeout);
        request = null;
        if (!disposed) {
          setLoading(false);
          nextCheck = Date.now() + delay;
          schedule();
        }
      }
    }

    const reconnect = () => load();
    refreshRef.current = load;
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("online", reconnect);
    schedule();
    return () => {
      disposed = true;
      refreshRef.current = null;
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("online", reconnect);
    };
  }, [enabled]);

  return { feed, loading, error, retry };
}
