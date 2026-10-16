import { analyze, type Strategy } from "./optimizer";

self.onmessage = (event: MessageEvent<{ values: number[]; limit: number; strategy: Strategy }>) => {
  const { values, limit, strategy } = event.data;
  self.postMessage(analyze(values, limit, strategy));
};
