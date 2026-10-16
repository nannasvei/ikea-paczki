import assert from "node:assert/strict";
import test from "node:test";
import { EXACT_LIMIT, greedyGroups, optimalGroups, parseAmounts, parseMoney, plan, sum, tightGroups } from "../app/optimizer.ts";

const values = (text: string) => parseAmounts(text).items.map(item => item.value);
const sorted = (list: number[]) => list.slice().sort((a, b) => a - b);
const complete = (groups: number[][], limit: number) => groups.filter(group => sum(group) >= limit).length;

/** Największa liczba rozłącznych podzbiorów o sumie >= limit — sprawdzenie siłowe. */
function bruteCount(list: number[], limit: number): number {
  const sums = new Array(1 << list.length).fill(0);
  for (let mask = 1; mask < sums.length; mask++) {
    const bit = mask & -mask;
    sums[mask] = sums[mask ^ bit] + list[31 - Math.clz32(bit)];
  }
  const memo = new Map<number, number>();
  const solve = (mask: number): number => {
    if (memo.has(mask)) return memo.get(mask)!;
    let best = 0;
    for (let subset = mask; subset; subset = (subset - 1) & mask) {
      if (sums[subset] >= limit) best = Math.max(best, 1 + solve(mask ^ subset));
    }
    memo.set(mask, best);
    return best;
  };
  return solve(sums.length - 1);
}

function randomList(seed: number, length: number, scale = 1): number[] {
  let state = seed;
  const next = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
  return Array.from({ length }, () => Math.ceil((next() < 0.8 ? 200 + next() * 6000 : 6000 + next() * 14000) / scale));
}

test("parses Polish currency without losing grosze", () => {
  assert.deepEqual(values("150,25 zł\n49.99 PLN"), [15025, 4999]);
});

test("parses names, quantities and thousands separators", () => {
  const { items, invalidLines } = parseAmounts("LACK stolik 35,99 zł\n2 x 4,99\n12,50 zł/szt. x 3\n1.234,56\n1 234\nKALLAX 77x77 89,99 zł");
  assert.deepEqual(invalidLines, []);
  assert.deepEqual(items.map(item => item.value), [3599, 499, 499, 1250, 1250, 1250, 123456, 123400, 8999]);
  assert.equal(items[0].name, "LACK stolik");
  assert.equal(items[8].name, "KALLAX 77x77");
  assert.deepEqual(items.map(item => item.line), [1, 2, 2, 3, 3, 3, 4, 5, 6]);
});

test("reports invalid lines by number", () => {
  const { items, invalidLines } = parseAmounts("35,99\nabc\n\n0x10\n1e3\n-5\n0");
  assert.deepEqual(items.map(item => item.value), [3599]);
  assert.deepEqual(invalidLines, [2, 4, 5, 6, 7]);
});

test("parses the package limit or rejects it", () => {
  assert.equal(parseMoney("150"), 15000);
  assert.equal(parseMoney("49,99 zł"), 4999);
  assert.equal(parseMoney("1 500 PLN"), 150000);
  for (const text of ["", "0", "-5", "abc", "150 x 2"]) assert.equal(parseMoney(text), null);
});

test("tight strategy chooses the closest available sum above the limit", () => {
  const groups = tightGroups([12900, 1199, 3799, 1999, 2000, 20000], 15000);
  assert.deepEqual(groups.map(sum), [5799, 16098, 20000]);
});

test("tight strategy orders incomplete, tight, and oversized packages", () => {
  const list = [17000, 15000, 9000, 6000, 8000, 5000, 1000];
  const groups = tightGroups(list, 15000);
  assert.deepEqual(groups.map(sum), [14000, 15000, 17000, 15000]);
  assert.deepEqual(groups.slice(-2), [[17000], [15000]]);
  assert.deepEqual(sorted(groups.flat()), sorted(list));
});

test("optimal strategy still assigns the remainder when valid packages exist", () => {
  const list = Array.from({ length: 19 }, (_, index) => index === 0 ? 15000 : 100);
  const groups = optimalGroups(list, 15000);
  assert.equal(groups.length, 1);
  assert.equal(sum(groups[0]), sum(list));
});

test("without a full package every strategy shows one incomplete package", () => {
  for (const strategy of [optimalGroups, greedyGroups, tightGroups]) {
    assert.deepEqual(strategy([1000, 2000], 15000), [[1000, 2000]]);
  }
});

test("fast strategy pairs large amounts with small ones", () => {
  const groups = greedyGroups([14000, 14000, 1000, 1000], 15000);
  assert.equal(complete(groups, 15000), 2);
});

test("plan matches brute force for package count and minimum extra", () => {
  // Kwoty w dziesiątkach groszy, żeby sprawdzenie siłowe każdej dopłaty było szybkie.
  const limit = 1500;
  for (let seed = 1; seed <= 40; seed++) {
    const list = randomList(seed, 2 + (seed % 7), 10);
    const result = plan(list, limit);
    const count = bruteCount(list, limit);
    assert.equal(result.count, count);
    assert.ok(result.exact);
    if (count) assert.equal(complete(result.groups, limit), count);
    assert.deepEqual(sorted(result.groups.flat()), sorted(list));

    let minimum = 0;
    for (let extra = 1; !minimum; extra++) if (bruteCount([...list, extra], limit) > count) minimum = extra;
    assert.equal(result.extra, minimum);
    assert.equal(complete(result.extraGroups, limit), count + 1);
    assert.ok(result.extraGroups[result.extraGroupIndex].includes(result.extra));
    assert.deepEqual(sorted(result.extraGroups.flat()), sorted([...list, result.extra]));
  }
});

test("amounts above the limit do not count towards the exact search", () => {
  const list = [...randomList(7, EXACT_LIMIT), 20000, 30000, 15000];
  const result = plan(list, 15000);
  assert.ok(result.exact);
  assert.ok(result.groups.some(group => group.length === 1 && group[0] === 30000));
});

test("long lists use an approximation whose extra still adds a package", () => {
  const limit = 15000;
  const list = randomList(3, EXACT_LIMIT + 15);
  const result = plan(list, limit);
  assert.equal(result.exact, false);
  assert.equal(complete(result.groups, limit), result.count);
  assert.ok(result.extra > 0 && result.extra <= limit);
  assert.equal(complete(result.extraGroups, limit), result.count + 1);
  assert.deepEqual(sorted(result.extraGroups.flat()), sorted([...list, result.extra]));
});
