export type Group = number[];

export type Item = { value: number; name: string; line: number };

export type Plan = {
  /** Paczki; reszta kwot doklejona do najmniejszej, a gdy nie ma żadnej pełnej — jedna niepełna. */
  groups: Group[];
  /** Liczba pełnych paczek. */
  count: number;
  /** Czy wynik jest na pewno najlepszy (dokładne przeszukanie). */
  exact: boolean;
  /** Najmniejsza dopłata (w groszach), która daje jeszcze jedną pełną paczkę. Przy exact=false — dopłata, która na pewno wystarczy. */
  extra: number;
  /** Podział po dodaniu dopłaty. */
  extraGroups: Group[];
  /** Indeks paczki w extraGroups, do której trafia dopłata. */
  extraGroupIndex: number;
};

/** Do tylu pozycji poniżej limitu wynik jest liczony dokładnie. */
export const EXACT_LIMIT = 20;
/** Największa akceptowana kwota pozycji i limitu: 100 000 zł. */
export const MAX_AMOUNT = 10_000_000;
const MAX_QUANTITY = 99;

const PRICE = String.raw`\d{1,3}(?:[ .]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
const CURRENCY = String.raw`(?:zł|zl|pln)\.?`;
const TIMES = String.raw`(?:x|×|\*)`;
const LINE = new RegExp(
  String.raw`^(?:(?<qtyBefore>\d{1,3})\s*(?:${TIMES}|szt\.?)\s*)?` +
  String.raw`(?:(?<name>.*?\S)\s+)??` +
  String.raw`(?<price>${PRICE})\s*(?<currency>${CURRENCY})?\s*(?:\/\s*szt\.?)?` +
  String.raw`(?:\s*${TIMES}\s*(?<qtyAfter>\d{1,3})(?:\s*szt\.?)?)?$`,
  "iu"
);
const MONEY = new RegExp(String.raw`^(?<price>${PRICE})\s*(?:${CURRENCY})?$`, "iu");

const normalizeSpaces = (text: string) => text.replace(/[\s  ]+/g, " ").trim();

function priceToCents(price: string): number {
  const compact = price.replace(/ /g, "");
  const decimal = /[.,](\d{1,2})$/.exec(compact);
  const integer = (decimal ? compact.slice(0, decimal.index) : compact).replace(/\./g, "");
  return Number(integer) * 100 + (decimal ? Number(decimal[1].padEnd(2, "0")) : 0);
}

/** Kwota wpisana w polu (np. limit): „150”, „150,00 zł”, „1 500”. Zwraca grosze albo null. */
export function parseMoney(text: string): number | null {
  const match = MONEY.exec(normalizeSpaces(text));
  if (!match?.groups) return null;
  const value = priceToCents(match.groups.price);
  return value > 0 && value <= MAX_AMOUNT ? value : null;
}

/**
 * Jedna pozycja w wierszu: „35,99 zł”, „LACK stolik 35,99 zł”, „2 x 35,99”, „35,99 zł/szt. x 2”.
 * Kropka lub spacja przed trzema cyframi to separator tysięcy („1.234,56”, „1 234”).
 */
export function parseAmounts(text: string): { items: Item[]; invalidLines: number[] } {
  const items: Item[] = [];
  const invalidLines: number[] = [];

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = normalizeSpaces(rawLine);
    if (!line) return;
    const groups = LINE.exec(line)?.groups;
    if (!groups) {
      invalidLines.push(index + 1);
      return;
    }
    let value = priceToCents(groups.price);
    let quantity = Number(groups.qtyBefore ?? groups.qtyAfter ?? 1);
    // „35 x 2” i „2 x 35” — przy dwóch liczbach całkowitych ilością jest mniejsza.
    const ambiguous = groups.qtyBefore && !groups.name && !groups.currency && /^\d+$/.test(groups.price);
    if (ambiguous && quantity > value / 100) [quantity, value] = [value / 100, quantity * 100];
    if (!(value > 0 && value <= MAX_AMOUNT && quantity >= 1 && quantity <= MAX_QUANTITY)) {
      invalidLines.push(index + 1);
      return;
    }
    for (let copy = 0; copy < quantity; copy++) items.push({ value, name: groups.name ?? "", line: index + 1 });
  });

  return { items, invalidLines };
}

export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function without(values: number[], used: number[]): number[] {
  const remaining = values.slice();
  for (const value of used) {
    const index = remaining.indexOf(value);
    if (index >= 0) remaining.splice(index, 1);
  }
  return remaining;
}

function finalize(values: number[], core: Group[]): Group[] {
  if (!core.length) return values.length ? [values.slice()] : [];
  for (const value of without(values, core.flat())) {
    core.reduce((best, group) => sum(group) < sum(best) ? group : best).push(value);
  }
  return core;
}

function splitOversized(values: number[], limit: number) {
  return {
    oversized: values.filter(value => value >= limit).map(value => [value]),
    smaller: values.filter(value => value < limit)
  };
}

/** Szybki podział: największa kwota, potem najmniejsza, która domyka paczkę (albo kolejna największa). */
function fillSeedGroups(values: number[], limit: number): Group[] {
  const remaining = values.slice().sort((a, b) => a - b);
  let rest = sum(remaining);
  const groups: Group[] = [];

  while (remaining.length && rest >= limit) {
    const group = [remaining.pop()!];
    let total = group[0];
    while (total < limit) {
      let low = 0;
      let high = remaining.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (total + remaining[middle] >= limit) high = middle;
        else low = middle + 1;
      }
      const value = low < remaining.length ? remaining.splice(low, 1)[0] : remaining.pop()!;
      group.push(value);
      total += value;
    }
    rest -= total;
    groups.push(group);
  }
  return groups;
}

export function greedyGroups(values: number[], limit: number): Group[] {
  const { oversized, smaller } = splitOversized(values, limit);
  return finalize(values, [...fillSeedGroups(smaller, limit), ...oversized]);
}

/** Podzbiór o najmniejszej sumie >= limit (programowanie dynamiczne po sumach w groszach). */
function closestSubsetIndexes(values: number[], limit: number): number[] | null {
  const reachedBy = new Int32Array(limit).fill(-1);
  reachedBy[0] = values.length;
  let maxReached = 0;
  let bestSum = Number.POSITIVE_INFINITY;
  let bestItem = -1;
  let bestFrom = -1;

  for (let item = 0; item < values.length && bestSum !== limit; item++) {
    const value = values[item];
    for (let current = Math.min(maxReached, limit - 1); current >= 0; current--) {
      if (reachedBy[current] < 0) continue;
      const next = current + value;
      if (next >= bestSum) continue;
      if (next >= limit) {
        bestSum = next;
        bestItem = item;
        bestFrom = current;
      } else if (reachedBy[next] < 0) {
        reachedBy[next] = item;
        if (next > maxReached) maxReached = next;
      }
    }
  }

  if (bestItem < 0) return null;
  const indexes = [bestItem];
  for (let current = bestFrom; current > 0; current -= values[reachedBy[current]]) indexes.push(reachedBy[current]);
  return indexes;
}

function tightSeedGroups(values: number[], limit: number): Group[] {
  let remaining = values.slice();
  const groups: Group[] = [];
  while (sum(remaining) >= limit) {
    const indexes = closestSubsetIndexes(remaining, limit);
    if (!indexes) break;
    const selected = new Set(indexes);
    groups.push(remaining.filter((_, index) => selected.has(index)));
    remaining = remaining.filter((_, index) => !selected.has(index));
  }
  return groups;
}

export function tightGroups(values: number[], limit: number): Group[] {
  const { oversized, smaller } = splitOversized(values, limit);
  const groups = tightSeedGroups(smaller, limit);
  const remaining = without(smaller, groups.flat());
  const incomplete = remaining.length ? [remaining] : [];
  return [...incomplete, ...groups, ...oversized];
}

type Core = { core: Group[]; extra: number; extraCore: Group[]; extraGroup: Group };

/**
 * Dokładnie: f[mask] = największa liczba pełnych paczek z pozycji w mask.
 * Wystarczą paczki minimalne (bez żadnej pozycji nadal >= limit). Dopłata x tworzy paczkę z resztą G,
 * gdy pozostałe pozycje M nadal dają tyle samo paczek: x = limit - sum(G), więc szukamy M o najmniejszej sumie.
 */
function exactCore(values: number[], limit: number): Core {
  const sorted = values.slice().sort((a, b) => a - b);
  const n = sorted.length;
  const size = 1 << n;
  const full = size - 1;
  const sums = new Int32Array(size);
  const byLowest = Array.from({ length: n }, () => [] as number[]);

  for (let mask = 1; mask < size; mask++) {
    const bit = mask & -mask;
    const lowest = 31 - Math.clz32(bit);
    sums[mask] = sums[mask ^ bit] + sorted[lowest];
    // Pozycje rosnąco, więc najniższy bit to najmniejsza kwota w paczce.
    if (sums[mask] >= limit && sums[mask] - sorted[lowest] < limit) byLowest[lowest].push(mask);
  }

  const best = new Uint8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const bit = mask & -mask;
    let count = best[mask ^ bit];
    const bound = Math.floor(sums[mask] / limit);
    if (count < bound) {
      for (const candidate of byLowest[31 - Math.clz32(bit)]) {
        if ((candidate & mask) !== candidate) continue;
        const next = best[mask ^ candidate] + 1;
        if (next > count) {
          count = next;
          if (count === bound) break;
        }
      }
    }
    best[mask] = count;
  }

  const rebuild = (start: number): Group[] => {
    const groups: Group[] = [];
    let mask = start;
    while (mask) {
      const bit = mask & -mask;
      if (best[mask] === best[mask ^ bit]) {
        mask ^= bit;
        continue;
      }
      const candidate = byLowest[31 - Math.clz32(bit)].find(c => (c & mask) === c && best[mask ^ c] + 1 === best[mask])!;
      const group: Group = [];
      for (let index = 0; index < n; index++) if (candidate & (1 << index)) group.push(sorted[index]);
      groups.push(group);
      mask ^= candidate;
    }
    return groups;
  };

  let keep = full;
  for (let mask = 0; mask < size; mask++) {
    if (best[mask] >= best[full] && sums[mask] < sums[keep]) keep = mask;
  }
  const extra = limit - (sums[full] - sums[keep]);
  const extraGroup: Group = [];
  for (let index = 0; index < n; index++) if ((full ^ keep) & (1 << index)) extraGroup.push(sorted[index]);
  extraGroup.push(extra);

  return { core: rebuild(full), extra, extraCore: [...rebuild(keep), extraGroup], extraGroup };
}

/** Przybliżenie dla długich list: lepszy z podziałów „ciasnego” i „szybkiego”; dopłata domyka resztę. */
function heuristicCore(values: number[], limit: number): Core {
  const options = [tightSeedGroups(values, limit), fillSeedGroups(values, limit)].map(core => ({
    core,
    rest: without(values, core.flat())
  }));
  const { core, rest } = options.reduce((best, option) =>
    option.core.length > best.core.length || (option.core.length === best.core.length && sum(option.rest) > sum(best.rest))
      ? option
      : best
  );
  const extra = limit - sum(rest);
  const extraGroup = [...rest, extra];
  return { core, extra, extraCore: [...core.map(group => group.slice()), extraGroup], extraGroup };
}

/** Najwięcej pełnych paczek i najmniejsza dopłata do kolejnej. */
export function plan(values: number[], limit: number): Plan {
  const { oversized, smaller } = splitOversized(values, limit);
  const exact = smaller.length <= EXACT_LIMIT;
  const { core, extra, extraCore, extraGroup } = exact ? exactCore(smaller, limit) : heuristicCore(smaller, limit);
  const extraGroups = finalize([...values, extra], [...extraCore, ...oversized.map(group => group.slice())]);

  return {
    groups: finalize(values, [...core, ...oversized]),
    count: core.length + oversized.length,
    exact,
    extra,
    extraGroups,
    extraGroupIndex: extraGroups.indexOf(extraGroup)
  };
}

export const optimalGroups = (values: number[], limit: number) => plan(values, limit).groups;

export const findMinimumExtra = (values: number[], limit: number) => plan(values, limit).extra;

export type Strategy = "optimal" | "tight" | "fast";

export type Analysis = { groups: Group[]; best: Plan };

export function analyze(values: number[], limit: number, strategy: Strategy): Analysis {
  const best = plan(values, limit);
  const groups = strategy === "tight" ? tightGroups(values, limit)
    : strategy === "fast" ? greedyGroups(values, limit)
    : best.groups;
  return { groups, best };
}
