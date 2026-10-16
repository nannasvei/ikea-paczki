import { useEffect, useState } from "react";
import { analyze, type Analysis, type Item, type Strategy } from "./optimizer";

export type AnalysisRequest = { values: number[]; items: Item[]; limit: number; strategy: Strategy };

type Shown = { key: string; request: AnalysisRequest; analysis: Analysis };

/**
 * Liczy podział w Web Workerze, żeby długie obliczenia nie blokowały strony.
 * Do czasu nowego wyniku zwraca poprzedni (pending=true); nowe zapytanie przerywa poprzednie.
 */
export function useAnalysis(request: AnalysisRequest | null) {
  const key = request ? JSON.stringify(request) : "";
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (analysis: Analysis) => {
      if (!cancelled) setShown({ key, request, analysis });
    };
    const computeHere = () => {
      worker?.terminate();
      timer = setTimeout(() => show(analyze(request.values, request.limit, request.strategy)));
    };

    try {
      worker = new Worker(new URL("./optimizer.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<Analysis>) => show(event.data);
      worker.onerror = computeHere;
      worker.postMessage(request);
    } catch {
      computeHere();
    }

    return () => {
      cancelled = true;
      worker?.terminate();
      clearTimeout(timer);
    };
    // request jest wyznaczony przez key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    shown: request ? shown : null,
    pending: request !== null && shown?.key !== key
  };
}
