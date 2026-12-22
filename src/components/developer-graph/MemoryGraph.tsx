"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import {
  DEFAULT_OPTIONS,
  type MemoryGraphData,
  type MemoryGraphEngine,
  type MemoryGraphOptions,
  type MemoryGraphTimings,
} from "./options";

export interface MemoryGraphProps extends Partial<Omit<MemoryGraphOptions, "timings">> {
  /** Czas etapów w sekundach; można podać tylko wybrane */
  timings?: Partial<MemoryGraphTimings>;
  /** Adres pliku z obiektami (z folderu public) */
  src?: string;
  /** Które obiekty pokazać i w jakiej kolejności, np. ["i4", "o5"] */
  sequence?: string[];
  /** Zatrzymuje animację na bieżącej klatce */
  paused?: boolean;
  /** Wywoływane, gdy zaczyna się budować kolejny obiekt */
  onObjectChange?: (object: { id: string; name: string }) => void;
  /** Wywoływane, gdy animacja nie może wystartować (np. brak WebGL 2) */
  onError?: (error: Error) => void;
  /** Opis dla czytników ekranu; bez niego animacja jest traktowana jako dekoracja */
  label?: string;
  className?: string;
  style?: CSSProperties;
  /** Treść nad animacją, np. nagłówek */
  children?: ReactNode;
}

// Jedno pobranie pliku na stronę, także przy kilku komponentach i w Strict Mode
const cache = new Map<string, Promise<MemoryGraphData>>();

function loadData(src: string): Promise<MemoryGraphData> {
  let request = cache.get(src);
  if (!request) {
    request = fetch(src).then(async (response) => {
      if (!response.ok) throw new Error(`MemoryGraph: ${src} zwrócił ${response.status}`);
      const data = (await response.json()) as MemoryGraphData;
      // Zdjęcia leżą obok pliku z opisem
      const base = new URL(src, window.location.href);
      return { objects: data.objects.map((object) => ({ ...object, photo: new URL(object.photo, base).href })) };
    });
    request.catch(() => cache.delete(src));
    cache.set(src, request);
  }
  return request;
}

export function MemoryGraph({
  src = "/memory-graph/objects.json",
  sequence,
  paused = false,
  timings,
  onObjectChange,
  onError,
  label,
  className,
  style,
  children,
  ...overrides
}: MemoryGraphProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MemoryGraphEngine | null>(null);
  const syncRef = useRef<() => void>(() => {});

  const given = Object.fromEntries(
    Object.entries(overrides).filter(([, value]) => value !== undefined),
  ) as Partial<MemoryGraphOptions>;
  const options: MemoryGraphOptions = {
    ...DEFAULT_OPTIONS,
    ...given,
    timings: { ...DEFAULT_OPTIONS.timings, ...timings },
  };
  const latest = useRef({ options, paused, onObjectChange, onError });

  // Nowe propsy trafiają do działającej animacji bez jej restartu
  useEffect(() => {
    latest.current = { options, paused, onObjectChange, onError };
    engineRef.current?.setOptions(options);
    syncRef.current();
  });

  const sequenceKey = sequence?.join("|") ?? "";

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let visible = true;
    let started = false;

    // Canvas powstaje tutaj, bo po zwolnieniu kontekstu WebGL nie da się go użyć ponownie (Strict Mode)
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const engine = engineRef.current;
      if (!engine) return;
      if (reduced.matches) {
        engine.setRunning(false);
        engine.drawStill();
      } else {
        engine.setRunning(visible && !document.hidden && !latest.current.paused);
      }
    };
    syncRef.current = sync;

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      sync();
    });
    observer.observe(host);
    // Kod, dane i WebGL wczytują się dopiero, gdy animacja zbliża się do ekranu
    const approach = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || started) return;
        started = true;
        approach.disconnect();
        start().catch(fail);
      },
      { rootMargin: "400px" },
    );
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);

    const start = async () => {
      const [{ createMemoryGraph }, { objects: all }] = await Promise.all([import("./engine"), loadData(src)]);
      if (cancelled) return;
      const ids = sequenceKey ? sequenceKey.split("|") : [];
      const picked = ids.length
        ? ids.flatMap((id) => all.find((object) => object.id === id) ?? [])
        : all;
      const engine = await createMemoryGraph(canvas, { objects: picked }, latest.current.options, (object) => {
        if (!cancelled) latest.current.onObjectChange?.({ id: object.id, name: object.name });
      });
      if (cancelled) {
        engine.destroy();
        return;
      }
      engineRef.current = engine;
      engine.setOptions(latest.current.options);
      sync();
    };
    const fail = (error: unknown) => {
      if (cancelled) return;
      const reason = error instanceof Error ? error : new Error(String(error));
      if (latest.current.onError) latest.current.onError(reason);
      else console.error(reason);
    };
    approach.observe(host);

    return () => {
      cancelled = true;
      observer.disconnect();
      approach.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      syncRef.current = () => {};
      engineRef.current?.destroy();
      engineRef.current = null;
      canvas.remove();
    };
  }, [src, sequenceKey]);

  return (
    <div
      ref={hostRef}
      className={className}
      role={label ? "group" : undefined}
      aria-label={label}
      style={{
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        background: options.background,
        ...style,
      }}
    >
      {children != null && <div style={{ position: "relative", zIndex: 1, height: "100%" }}>{children}</div>}
    </div>
  );
}

export default MemoryGraph;
