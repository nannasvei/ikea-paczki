const PACKAGES_EXACT_MAX = 18;

function parsePackageAmounts(text) {
  const amounts = [];
  const pattern = /(\d{1,3}(?:[   ]\d{3})+|\d+)(?:[.,](\d{1,2}))?/g;
  let match;
  while ((match = pattern.exec(String(text || "")))) {
    const whole = Number(match[1].replace(/[^\d]/g, ""));
    const fraction = match[2] ? Number(match[2].padEnd(2, "0")) : 0;
    const cents = whole * 100 + fraction;
    if (cents > 0) amounts.push(cents);
  }
  return amounts;
}

function packagesSum(values) {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function packagesCoupon(total, limits) {
  let coupon = 0;
  for (const limit of limits) if (total >= limit) coupon = limit;
  return coupon;
}

function packagesExact(values, limits, worth) {
  const count = values.length;
  const size = 1 << count;
  const sums = new Int32Array(size);
  const coupon = new Int32Array(size);
  const best = new Int32Array(size);
  const used = new Int32Array(size);
  const pick = new Int32Array(size);

  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    sums[mask] = sums[mask ^ low] + values[31 - Math.clz32(low)];
    const limit = packagesCoupon(sums[mask], limits);
    coupon[mask] = limit ? worth(limit) : 0;
  }

  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    const others = mask ^ low;
    let bestScore = best[others];
    let bestUsed = used[others];
    let bestPick = 0;
    for (let sub = others; ; sub = (sub - 1) & others) {
      const group = sub | low;
      const value = coupon[group];
      if (value) {
        const left = mask ^ group;
        const score = value + best[left];
        const spent = sums[group] + used[left];
        if (score > bestScore || (score === bestScore && spent < bestUsed)) {
          bestScore = score;
          bestUsed = spent;
          bestPick = group;
        }
      }
      if (!sub) break;
    }
    best[mask] = bestScore;
    used[mask] = bestUsed;
    pick[mask] = bestPick;
  }

  const packages = [];
  const rest = [];
  for (let mask = size - 1; mask; ) {
    const group = pick[mask];
    if (group) {
      const items = [];
      for (let item = 0; item < count; item++) if (group & (1 << item)) items.push(values[item]);
      packages.push(items);
      mask ^= group;
    } else {
      const low = mask & -mask;
      rest.push(values[31 - Math.clz32(low)]);
      mask ^= low;
    }
  }
  return { packages, rest };
}

function packagesTightestSubset(values, limit) {
  const cap = limit + Math.max(...values);
  const reach = new Int16Array(cap + 1).fill(-1);
  reach[0] = -2;
  values.forEach((value, item) => {
    for (let total = cap - value; total >= 0; total--) {
      if (reach[total] !== -1 && reach[total + value] === -1) reach[total + value] = item;
    }
  });
  for (let total = limit; total <= cap; total++) {
    if (reach[total] === -1) continue;
    const picked = new Set();
    for (let left = total; left > 0; left -= values[reach[left]]) picked.add(reach[left]);
    return { picked, total };
  }
  return null;
}

function packagesGreedy(values, limits, worth) {
  const packages = [];
  let rest = values.slice();
  let score = 0;
  while (rest.length) {
    let chosen = null;
    for (const limit of limits) {
      if (packagesSum(rest) < limit) continue;
      const found = packagesTightestSubset(rest, limit);
      if (!found) continue;
      const ratio = worth(limit) / found.total;
      if (!chosen || ratio > chosen.ratio || (ratio === chosen.ratio && limit > chosen.limit)) {
        chosen = { ...found, ratio, limit };
      }
    }
    if (!chosen) break;
    score += worth(chosen.limit);
    packages.push(rest.filter((_, item) => chosen.picked.has(item)));
    rest = rest.filter((_, item) => !chosen.picked.has(item));
  }
  return { packages, rest, score };
}

function packagesApprox(values, limits, worth) {
  const tries = [limits, ...limits.map((limit) => [limit])].map((set) => packagesGreedy(values, set, worth));
  return tries.reduce((best, next) => (next.score > best.score ? next : best));
}

function solvePackages(amounts, limits, worth = (limit) => limit) {
  const sortedLimits = limits.slice().sort((a, b) => a - b);
  const top = sortedLimits[sortedLimits.length - 1];
  const sorted = amounts.slice().sort((a, b) => b - a);
  const big = sorted.filter((value) => value >= top).map((value) => [value]);
  const small = sorted.filter((value) => value < top);
  const exact = small.length <= PACKAGES_EXACT_MAX;
  const solved = exact ? packagesExact(small, sortedLimits, worth) : packagesApprox(small, sortedLimits, worth);
  const byValue = (a, b) => b - a;
  const packages = big
    .concat(solved.packages)
    .map((group) => {
      const items = group.slice().sort(byValue);
      const total = packagesSum(items);
      return { items, total, coupon: packagesCoupon(total, sortedLimits) };
    })
    .sort((a, b) => b.coupon - a.coupon || b.total - a.total);
  const rest = solved.rest.slice().sort(byValue);
  return { packages, rest, restTotal: packagesSum(rest), limits: sortedLimits, exact };
}

function packagesCouponCombos(kinds, total, count) {
  const combos = [];
  const walk = (index, picked, worth, need, used) => {
    if (index === kinds.length) {
      if (worth > 0 && need <= total && used <= count) combos.push({ picked: picked.slice(), worth, need, used });
      return;
    }
    for (let times = 0; times <= kinds[index].count; times++) {
      picked.push(times);
      walk(index + 1, picked, worth + times * kinds[index].worth, need + times * kinds[index].min, used + times);
      picked.pop();
      if (need + (times + 1) * kinds[index].min > total) break;
    }
  };
  walk(0, [], 0, 0, 0);
  return combos.sort((a, b) => b.worth - a.worth || a.used - b.used || a.need - b.need);
}

function packagesCoverExact(values, mins) {
  const count = values.length;
  const size = 1 << count;
  const goal = mins.length;
  const level = new Int32Array(size).fill(-1);
  const fill = new Int32Array(size);
  const parent = new Int8Array(size).fill(-1);
  const sums = new Int32Array(size);
  level[0] = 0;
  let best = -1;
  for (let mask = 0; mask < size; mask++) {
    if (mask) {
      const low = mask & -mask;
      sums[mask] = sums[mask ^ low] + values[31 - Math.clz32(low)];
    }
    if (level[mask] < 0) continue;
    if (level[mask] === goal) {
      if (best < 0 || sums[mask] < sums[best]) best = mask;
      continue;
    }
    for (let item = 0; item < count; item++) {
      const bit = 1 << item;
      if (mask & bit) continue;
      let nextLevel = level[mask];
      let nextFill = fill[mask] + values[item];
      if (nextFill >= mins[nextLevel]) {
        nextLevel++;
        nextFill = 0;
      }
      const next = mask | bit;
      if (nextLevel > level[next] || (nextLevel === level[next] && nextFill > fill[next])) {
        level[next] = nextLevel;
        fill[next] = nextFill;
        parent[next] = item;
      }
    }
  }
  if (best < 0) return null;
  const order = [];
  for (let mask = best; mask; mask ^= 1 << parent[mask]) order.unshift(parent[mask]);
  const groups = [];
  let current = [];
  let sum = 0;
  order.forEach((item) => {
    current.push(item);
    sum += values[item];
    if (sum >= mins[groups.length]) {
      groups.push(current);
      current = [];
      sum = 0;
    }
  });
  return { groups, used: best };
}

function packagesCoverFast(values, mins) {
  const free = values.map((_, item) => item);
  const putBack = (item) => {
    let at = free.findIndex((other) => values[other] < values[item]);
    if (at < 0) at = free.length;
    free.splice(at, 0, item);
  };
  const groups = [];
  for (const min of mins) {
    let single = -1;
    for (let at = free.length - 1; at >= 0; at--) {
      if (values[free[at]] >= min) {
        single = at;
        break;
      }
    }
    if (single >= 0) {
      groups.push(free.splice(single, 1));
      continue;
    }
    const group = [];
    let sum = 0;
    while (sum < min && free.length) {
      const item = free.shift();
      group.push(item);
      sum += values[item];
    }
    if (sum < min) return null;
    const last = group.pop();
    sum -= values[last];
    let swap = -1;
    for (let at = free.length - 1; at >= 0; at--) {
      if (sum + values[free[at]] >= min) {
        swap = at;
        break;
      }
    }
    if (swap >= 0 && values[free[swap]] < values[last]) {
      group.push(free.splice(swap, 1)[0]);
      putBack(last);
    } else {
      group.push(last);
    }
    groups.push(group);
  }
  return groups;
}

function solveOwnedCoupons(amounts, kinds) {
  const values = amounts.slice().sort((a, b) => b - a);
  const owned = kinds.filter((kind) => kind.count > 0).map((kind) => ({ ...kind, count: Math.min(kind.count, values.length) }));
  const finish = (groups, exact) => {
    const byValue = (a, b) => b - a;
    const taken = new Set(groups.flatMap((group) => group.items));
    const packages = groups
      .map((group) => ({ items: group.items.map((item) => values[item]).sort(byValue), coupon: group.coupon }))
      .map((group) => ({ ...group, total: packagesSum(group.items) }));
    const totals = packages.slice().sort((a, b) => b.total - a.total);
    const coupons = packages.map((group) => group.coupon).sort((a, b) => b.min - a.min || b.worth - a.worth);
    const ready = totals.map((group, slot) => ({ items: group.items, total: group.total, coupon: coupons[slot] }));
    const rest = values.filter((_, item) => !taken.has(item)).sort(byValue);
    return { packages: ready, rest, restTotal: packagesSum(rest), exact };
  };
  if (!values.length || !owned.length) return finish([], true);
  const combos = packagesCouponCombos(owned, packagesSum(values), values.length);
  const canExact = values.length <= PACKAGES_EXACT_MAX;
  const deadline = Date.now() + 1200;
  let proven = true;
  for (const combo of combos) {
    const chosen = combo.picked
      .flatMap((times, kind) => Array.from({ length: times }, () => owned[kind]))
      .sort((a, b) => b.min - a.min || b.worth - a.worth);
    const mins = chosen.map((coupon) => coupon.min);
    const fast = packagesCoverFast(values, mins);
    if (fast) return finish(fast.map((items, slot) => ({ items, coupon: chosen[slot] })), proven);
    if (!canExact || Date.now() > deadline) {
      proven = false;
      continue;
    }
    const cover = packagesCoverExact(values, mins);
    if (cover) return finish(cover.groups.map((items, slot) => ({ items, coupon: chosen[slot] })), proven);
  }
  return finish([], proven);
}

function packagesParseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = String(text || "").replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const PACKAGES_IMAGE_PATTERN = /^https:\/\/www\.ikea\.com\/\S+\.(?:jpe?g|png|webp)(?:\?\S*)?$/i;

function packagesSheetImage(cells) {
  return cells.map((cell) => String(cell ?? "").trim()).find((cell) => PACKAGES_IMAGE_PATTERN.test(cell)) || "";
}

function packagesRowsFromCsv(text) {
  const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const rows = [];
  const seen = new Set();
  const repeats = new Map();
  packagesParseCsv(text).forEach((cells) => {
    const link = clean(cells[11]);
    const match = link.match(/buy-from-ikea\/#\/([^/\s"]+)\/(\d+)/i);
    if (match ? seen.has(match[2]) : !clean(cells[2]) || !/\d/.test(clean(cells[7]))) return;
    let key = match ? match[2] : `a${clean(cells[4]).replace(/\D/g, "") || clean(cells[2])}`;
    if (!match) {
      const count = (repeats.get(key) || 0) + 1;
      repeats.set(key, count);
      key = `${key}#${count}`;
    }
    seen.add(key);
    rows.push({
      offerNumber: key,
      status: clean(cells[0]),
      nazwa: clean(cells[2]),
      opis: clean(cells[3]),
      cena: clean(cells[7]),
      miasto: (clean(cells[12]) || (match ? decodeURIComponent(match[1]) : "bez miasta")).toLowerCase().replace(/[+\s-]+/g, " "),
      link,
      procent: clean(cells[8]),
      zdjecie: packagesSheetImage(cells),
    });
  });
  return rows;
}

function packagesSheetCsvUrl(link) {
  const id = (String(link || "").match(/\/spreadsheets\/d\/([\w-]+)/) || [])[1];
  if (!id) return "";
  const gid = (String(link).match(/[#&?]gid=(\d+)/) || [])[1];
  return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&${gid ? `gid=${gid}` : "sheet=AKTUALNE"}`;
}

(() => {
  const LIMITS = [150, 250];
  const LIMIT_WORTH = { 150: 50, 250: 75 };
  const limitWorth = (cents) => (LIMIT_WORTH[cents / 100] || 0) * 100;
  const IMBUS = [
    { pln: 10, points: 20, icon: "💵", color: "#3fae5a" },
    { pln: 20, points: 40, icon: "💶", color: "#2a9fd8" },
    { pln: 50, points: 100, icon: "💷", color: "#c95fc8" },
    { pln: 100, points: 200, icon: "💴", color: "#a8733f" },
  ];
  const IMBUS_MIN_EXTRA = 100;
  const imbusMinimum = (coupon) => coupon.pln * 100 + IMBUS_MIN_EXTRA;
  const LIMITS_KEY = "ikea_viewer_packages_limits";
  const REMOVED_LIMITS_KEY = "ikea_viewer_packages_removed_limits";
  const REMOVED_IMBUS_KEY = "ikea_viewer_packages_removed_imbus";
  const OLD_LIMIT_KEY = "ikea_viewer_packages_limit";
  const IMBUS_KEY = "ikea_viewer_packages_imbus";
  const IMBUS_COUNTS_KEY = "ikea_viewer_packages_imbus_counts";
  const CITIES_KEY = "ikea_viewer_packages_cities";
  const UNCHECKED_KEY = "ikea_viewer_packages_unchecked";
  const PREFER_IMBUS_KEY = "ikea_viewer_packages_prefer_imbus";
  const DEFAULT_CITY = "katowice";
  const SHEET_LINK_KEY = "ikea_paczki_sheet_link";
  const SHEET_CACHE_KEY = "ikea_paczki_sheet_cache";
  const DISCOUNT_SCALE_MIN = 25;
  const DISCOUNT_SCALE_MAX = 80;
  const dialog = document.getElementById("packagesDialog");
  const button = document.getElementById("packagesButton");
  if (!dialog) return;
  const limitsBox = document.getElementById("packagesLimits");
  const imbusBox = document.getElementById("packagesImbus");
  const input = document.getElementById("packagesInput");
  const summary = document.getElementById("packagesSummary");
  const result = document.getElementById("packagesResult");
  const sheetButton = document.getElementById("packagesSheetButton");
  const sheetStatus = document.getElementById("packagesSheetStatus");
  const citiesBox = document.getElementById("packagesCities");
  const rowsBox = document.getElementById("packagesSheetRows");
  const linkInput = document.getElementById("packagesSheetLink");
  const money = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const zl = (cents) => `${money.format(cents / 100)} zł`;
  let timer = 0;
  let sheetRows = [];
  let sheetLoaded = false;
  let sheetLoading = false;
  let currentLimits = [];

  function readSaved(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(Array.from(value)));
    } catch {}
  }

  function savedSet(key, allowed, fallback) {
    const saved = readSaved(key);
    if (!Array.isArray(saved)) return new Set(fallback);
    return new Set(allowed ? saved.filter((value) => allowed.includes(value)) : saved.map(String));
  }

  const oldLimit = Number(readSaved(OLD_LIMIT_KEY));
  const removedLimits = savedSet(REMOVED_LIMITS_KEY, LIMITS, []);
  const removedImbus = savedSet(REMOVED_IMBUS_KEY, IMBUS.map((coupon) => coupon.pln), []);
  const shownLimits = () => LIMITS.filter((value) => !removedLimits.has(value));
  const shownImbus = () => IMBUS.filter((coupon) => !removedImbus.has(coupon.pln));
  let active = savedSet(LIMITS_KEY, LIMITS, LIMITS.includes(oldLimit) ? [oldLimit] : [150]);
  active.forEach((value) => removedLimits.has(value) && active.delete(value));
  if (!active.size && shownLimits().length) active = new Set([shownLimits().includes(150) ? 150 : shownLimits()[0]]);
  const imbusCounts = new Map();
  (() => {
    const saved = readSaved(IMBUS_COUNTS_KEY);
    const old = readSaved(IMBUS_KEY);
    IMBUS.forEach((coupon) => {
      let count = 0;
      if (saved && typeof saved === "object" && !Array.isArray(saved)) count = Math.floor(Number(saved[coupon.pln]) || 0);
      else if (Array.isArray(old) && old.includes(coupon.pln)) count = 1;
      imbusCounts.set(coupon.pln, removedImbus.has(coupon.pln) ? 0 : Math.max(0, count));
    });
  })();
  const saveImbusCounts = () => {
    try {
      localStorage.setItem(IMBUS_COUNTS_KEY, JSON.stringify(Object.fromEntries(imbusCounts)));
    } catch {}
  };
  const savedCities = readSaved(CITIES_KEY);
  let cities = savedSet(CITIES_KEY, null, [DEFAULT_CITY]);
  const unchecked = savedSet(UNCHECKED_KEY, null, []);
  const preferImbus = savedSet(PREFER_IMBUS_KEY, null, []);

  function plural(count) {
    const tens = count % 100;
    const ones = count % 10;
    if (count === 1) return "paczka";
    if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return "paczki";
    return "paczek";
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function cityLabel(city) {
    return city.replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
  }

  function rowCents(row) {
    return parsePackageAmounts(row.cena)[0] || 0;
  }

  function thumb(src, alt, className) {
    const box = element("span", className);
    if (!src) {
      box.textContent = "📦";
      return box;
    }
    const image = element("img");
    image.loading = "lazy";
    image.alt = alt || "";
    image.src = /^https:\/\/www\.ikea\.com\/[^?]+$/i.test(src) ? `${src}?f=xxs` : src;
    image.addEventListener("error", () => {
      image.remove();
      box.textContent = "📦";
    });
    box.append(image);
    return box;
  }

  function discount(text) {
    const node = element("span", "discount packages-discount", text || "");
    const percent = Math.abs(parseFloat(String(text || "").replace(",", ".")));
    if (Number.isFinite(percent)) {
      const t = ((percent - DISCOUNT_SCALE_MIN) / (DISCOUNT_SCALE_MAX - DISCOUNT_SCALE_MIN)) * 100;
      node.style.setProperty("--discount-t", String(Math.round(Math.min(100, Math.max(0, t)))));
    }
    return node;
  }

  function imbusChip(coupon) {
    const chip = element("span", "packages-imbus-chip", `${coupon.icon} −${coupon.pln} zł`);
    chip.style.setProperty("--coupon", coupon.color);
    return chip;
  }

  function visibleRows() {
    return sheetRows.filter((row) => cities.has(row.miasto) && rowCents(row) > 0);
  }

  function rowItem(row) {
    return {
      cents: rowCents(row),
      name: row.nazwa || row.offerNumber,
      title: [row.opis, row.procent, row.offerNumber].filter(Boolean).join(" · "),
      image: row.zdjecie,
      procent: row.procent,
    };
  }

  function pickedItems() {
    const picked = visibleRows().filter((row) => !unchecked.has(row.offerNumber));
    const limitItems = picked.filter((row) => !preferImbus.has(row.offerNumber)).map(rowItem);
    const imbusItems = picked.filter((row) => preferImbus.has(row.offerNumber)).map(rowItem);
    parsePackageAmounts(input.value).forEach((cents) => limitItems.push({ cents, name: "", title: "wpisane ręcznie" }));
    return { limitItems, imbusItems };
  }

  function labeler(items) {
    const byCents = new Map();
    items.forEach((item) => {
      if (!byCents.has(item.cents)) byCents.set(item.cents, []);
      byCents.get(item.cents).push(item);
    });
    return (cents) => (byCents.get(cents) || []).shift() || { cents, name: "", title: "" };
  }

  function pill(item) {
    const node = element("span", "packages-pill");
    if (item.image !== undefined) node.append(thumb(item.image, item.name, "packages-pill-img"));
    if (item.name) node.append(element("b", "", item.name));
    node.append(element("span", "", zl(item.cents)));
    if (item.procent) node.append(discount(item.procent));
    if (item.title) node.title = item.title;
    return node;
  }

  function card(title, note, items, kind, hint, chip) {
    const node = element("div", `packages-card${kind ? ` is-${kind}` : ""}`);
    if (chip) node.style.setProperty("--coupon", chip.color);
    const head = element("div", "packages-card-head");
    const left = element("span", "", title);
    if (chip) left.append(" ", imbusChip(chip));
    head.append(left, element("small", "", note));
    const pills = element("div", "packages-pills");
    items.forEach((item) => pills.append(pill(item)));
    node.append(head, pills);
    if (hint) node.append(element("div", "packages-card-hint", hint));
    return node;
  }

  const priceNote = (before, after) => `przed kuponem ${zl(before)} → po kuponie ${zl(after)}`;

  function couponsLine(packages) {
    const counts = new Map();
    packages.forEach((group) => counts.set(group.coupon, (counts.get(group.coupon) || 0) + 1));
    return Array.from(counts, ([coupon, count]) => `${count}× ${coupon / 100} (−${limitWorth(coupon) / 100} zł)`).join(" + ");
  }

  function renderCities() {
    const known = Array.from(new Set(sheetRows.map((row) => row.miasto))).sort((a, b) => a.localeCompare(b, "pl"));
    citiesBox.replaceChildren();
    known.forEach((city) => {
      const label = element("label", `packages-city${cities.has(city) ? " is-active" : ""}`);
      const box = element("input");
      box.type = "checkbox";
      box.checked = cities.has(city);
      box.addEventListener("change", () => {
        if (box.checked) cities.add(city);
        else cities.delete(city);
        save(CITIES_KEY, cities);
        renderCities();
        renderRows();
        render();
      });
      const count = sheetRows.filter((row) => row.miasto === city).length;
      label.append(box, ` ${cityLabel(city)} `, element("small", "", String(count)));
      citiesBox.append(label);
    });
  }

  function preferButton(row, imbus) {
    const chosen = preferImbus.has(row.offerNumber) === imbus;
    const node = element("button", `packages-prefer${chosen ? " is-active" : ""}${imbus ? " is-imbus" : ""}`, imbus ? "🔧" : "🎟️");
    node.append(element("span", "packages-prefer-label", imbus ? " Imbus" : " Próg"));
    node.type = "button";
    node.title = imbus ? "Osobna paczka z największym kuponem za imbusy" : "Wlicz do progów kuponów";
    node.addEventListener("click", () => {
      if (imbus) preferImbus.add(row.offerNumber);
      else preferImbus.delete(row.offerNumber);
      save(PREFER_IMBUS_KEY, preferImbus);
      renderRows();
      render();
    });
    return node;
  }

  function renderRows() {
    const rows = visibleRows();
    rowsBox.replaceChildren();
    if (!sheetLoaded) return;
    if (!rows.length) {
      rowsBox.append(element("p", "settings-status", cities.size ? "Brak ofert z ceną w wybranych miastach." : "Zaznacz miasto."));
      return;
    }
    const table = element("table", "packages-table");
    const head = element("tr");
    const allCell = element("th");
    const allBox = element("input");
    allBox.type = "checkbox";
    allBox.title = "Wszystkie z wybranych miast";
    const checkedCount = rows.filter((row) => !unchecked.has(row.offerNumber)).length;
    allBox.checked = checkedCount === rows.length;
    allBox.indeterminate = checkedCount > 0 && checkedCount < rows.length;
    allBox.addEventListener("change", () => {
      rows.forEach((row) => {
        if (allBox.checked) unchecked.delete(row.offerNumber);
        else unchecked.add(row.offerNumber);
      });
      save(UNCHECKED_KEY, unchecked);
      renderRows();
      render();
    });
    allCell.append(allBox);
    head.append(allCell, element("th", "", ""), element("th", "", "Przedmiot"), element("th", "", "Status"), element("th", "is-num", "%"), element("th", "is-num", "Cena"), element("th", "", "Kupon"));
    const thead = element("thead");
    thead.append(head);
    const tbody = element("tbody");
    rows.forEach((row) => {
      const off = unchecked.has(row.offerNumber);
      const line = element("tr", off ? "is-off" : "");
      line.title = `${row.offerNumber} · ${cityLabel(row.miasto)}`;
      const box = element("input");
      box.type = "checkbox";
      box.checked = !off;
      box.addEventListener("change", () => {
        if (box.checked) unchecked.delete(row.offerNumber);
        else unchecked.add(row.offerNumber);
        save(UNCHECKED_KEY, unchecked);
        renderRows();
        render();
      });
      const checkCell = element("td");
      checkCell.append(box);
      const imageCell = element("td");
      imageCell.append(thumb(row.zdjecie, row.nazwa, "packages-table-img"));
      const nameCell = element("td", "packages-table-name");
      nameCell.append(element("b", "", row.nazwa || row.offerNumber), element("small", "", row.opis));
      const percentCell = element("td", "is-num");
      percentCell.append(discount(row.procent));
      const preferCell = element("td", "packages-prefer-cell");
      preferCell.append(preferButton(row, false), preferButton(row, true));
      line.append(
        checkCell,
        imageCell,
        nameCell,
        element("td", `packages-sheet-badge${row.status ? "" : " is-empty"}`, row.status || "—"),
        percentCell,
        element("td", "is-num packages-sheet-price", zl(rowCents(row))),
        preferCell,
      );
      [checkCell, imageCell, nameCell].forEach((cell) => cell.addEventListener("click", (event) => {
        if (event.target !== box) box.click();
      }));
      tbody.append(line);
    });
    table.append(thead, tbody);
    rowsBox.append(table);
  }

  async function fetchSheetServer() {
    const response = await fetch("/api/packages/sheet", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return Array.isArray(data.rows) ? data.rows : [];
  }

  async function fetchSheetDirect() {
    const link = linkInput.value.trim();
    try {
      localStorage.setItem(SHEET_LINK_KEY, link);
    } catch {}
    const url = packagesSheetCsvUrl(link);
    if (!url) throw new Error("Wklej link do arkusza Google (docs.google.com/spreadsheets/d/...).");
    let response;
    try {
      response = await fetch(url, { cache: "no-store" });
    } catch {
      throw new Error("Google nie oddał arkusza - czy jest udostępniony „każdy, kto ma link”?");
    }
    const text = await response.text();
    if (!response.ok || !/text\/csv/i.test(response.headers.get("content-type") || "")) {
      throw new Error(`Google odpowiedział ${response.status} bez CSV - czy arkusz jest udostępniony „każdy, kto ma link”?`);
    }
    const rows = packagesRowsFromCsv(text);
    try {
      localStorage.setItem(SHEET_CACHE_KEY, JSON.stringify({ at: Date.now(), rows }));
    } catch {}
    return rows;
  }

  async function loadSheet() {
    if (sheetLoading) return;
    sheetLoading = true;
    sheetButton.disabled = true;
    sheetStatus.textContent = "⏳ pobieram arkusz...";
    try {
      sheetRows = linkInput ? await fetchSheetDirect() : await fetchSheetServer();
      sheetLoaded = true;
      if (!Array.isArray(savedCities) && !sheetRows.some((row) => row.miasto === DEFAULT_CITY)) cities = new Set();
      const time = new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
      sheetStatus.textContent = `✅ ${sheetRows.length} ofert z arkusza · ${time}`;
    } catch (error) {
      sheetStatus.textContent = `❌ ${error.message}`;
    } finally {
      sheetLoading = false;
      sheetButton.disabled = false;
      renderCities();
      renderRows();
      render();
    }
  }

  function renderImbus(imbusItems) {
    if (!imbusItems.length) return 0;
    const kinds = shownImbus().map((coupon) => ({ min: imbusMinimum(coupon), worth: coupon.pln * 100, count: imbusCounts.get(coupon.pln) || 0, ref: coupon }));
    const owned = kinds.some((kind) => kind.count > 0);
    const solved = solveOwnedCoupons(imbusItems.map((item) => item.cents), kinds);
    const label = labeler(imbusItems);
    const used = solved.packages.map((group) => group.coupon.ref);
    const pln = used.reduce((sum, coupon) => sum + coupon.pln, 0);
    const points = used.reduce((sum, coupon) => sum + coupon.points, 0);
    const count = solved.packages.length;
    result.append(element("div", "packages-count packages-imbus-count", `🔧 ${count} ${plural(count)} z imbusami`));
    const info = element("p", "settings-status");
    IMBUS.forEach((coupon) => {
      const times = used.filter((entry) => entry === coupon).length;
      if (times) info.append(`${times}× `, imbusChip(coupon), " ");
    });
    const imbusTotal = packagesSum(imbusItems.map((item) => item.cents));
    info.append(count ? `· razem −${pln} zł · ${points} imbusów · ${priceNote(imbusTotal, imbusTotal - pln * 100)}` : owned ? "za mało na najmniejszy posiadany kupon" : "ustaw, ile masz kuponów z imbusów (− / +)");
    result.append(info);
    const left = kinds.filter((kind) => kind.count > used.filter((entry) => entry === kind.ref).length);
    if (count && left.length) {
      const spare = element("p", "settings-status", "Zostaje: ");
      left.forEach((kind) => spare.append(`${kind.count - used.filter((entry) => entry === kind.ref).length}× `, imbusChip(kind.ref), " "));
      result.append(spare);
    }
    if (!solved.exact) {
      result.append(element("p", "settings-status", "⚠️ Imbusy: wynik przybliżony (dużo pozycji albo kuponów) - może istnieć układ z większym rabatem."));
    }
    solved.packages.forEach((group, index) => {
      const coupon = used[index];
      const above = solvedLimitsAbove(group.total);
      const hint = above ? `🎟️ albo próg ${above / 100} zł: dołóż ${zl(above - group.total)}` : "";
      result.append(card(`🔧 Imbus ${index + 1}`, priceNote(group.total, group.total - coupon.pln * 100), group.items.map(label), "imbus", hint, coupon));
    });
    if (solved.rest.length) {
      const note = count ? "dorzuć do dowolnej paczki z imbusem - kupon się nie zmniejszy" : "bez kuponu";
      result.append(card(`Bez kuponu · ${zl(solved.restTotal)}`, note, solved.rest.map(label), "rest"));
    }
    return pln * 100;
  }

  function solvedLimitsAbove(cents) {
    return currentLimits.find((value) => value > cents) || 0;
  }

  function render() {
    const { limitItems, imbusItems } = pickedItems();
    const amounts = limitItems.map((item) => item.cents);
    currentLimits = Array.from(active, (value) => value * 100).sort((a, b) => a - b);
    result.replaceChildren();
    if (!amounts.length && !imbusItems.length) {
      summary.textContent = "Zaznacz oferty z arkusza albo wpisz kwoty - po jednej w wierszu.";
      return;
    }
    const all = amounts.concat(imbusItems.map((item) => item.cents));
    summary.textContent = `${all.length} poz. · razem ${zl(packagesSum(all))}${currentLimits.length ? ` · progi ${currentLimits.map((value) => value / 100).join(" / ")} zł` : ""}`;
    const low = currentLimits[0];
    let saved = 0;

    if (amounts.length && !currentLimits.length) {
      result.append(element("p", "settings-status", "⚠️ Wszystkie progi kuponów usunięte - przywróć je przyciskiem ↺ w wierszu „Progi kuponów”."));
    }
    if (amounts.length && currentLimits.length) {
      const solved = solvePackages(amounts, currentLimits, limitWorth);
      const label = labeler(limitItems);
      const count = solved.packages.length;
      const discountTotal = packagesSum(solved.packages.map((group) => limitWorth(group.coupon)));
      const over = packagesSum(solved.packages.map((group) => group.total - group.coupon));
      const limitTotal = packagesSum(amounts);
      saved += discountTotal;
      result.append(element("div", "packages-count", `📦 ${count} ${plural(count)}${count ? ` · 🎟️ ${couponsLine(solved.packages)}` : ""}`));
      if (count) {
        result.append(element("p", "settings-status", `Rabat razem −${zl(discountTotal)} · ponad progi ${zl(over)} · bez kuponu ${zl(solved.restTotal)} · ${priceNote(limitTotal, limitTotal - discountTotal)}`));
      }
      const extra = element("div", "packages-extra");
      extra.append(element("span", "", "➕ dopłać "), element("strong", "", zl(low - solved.restTotal)), element("span", "", ` → kolejny próg ${low / 100} zł (−${limitWorth(low) / 100} zł)`));
      result.append(extra);
      if (!solved.exact) {
        result.append(element("p", "settings-status", `⚠️ Ponad ${PACKAGES_EXACT_MAX} pozycji poniżej najwyższego progu - wynik przybliżony, może istnieć lepszy układ.`));
      }
      solved.packages.forEach((group, index) => {
        const next = solved.limits.find((value) => value > group.coupon);
        const hint = next ? `⬆️ do kuponu ${next / 100} zł brakuje ${zl(next - group.total)}` : "";
        result.append(card(`Paczka ${index + 1} · 🎟️ ${group.coupon / 100} (−${limitWorth(group.coupon) / 100} zł)`, priceNote(group.total, group.total - limitWorth(group.coupon)), group.items.map(label), "", hint));
      });
      if (solved.rest.length) {
        result.append(card(`Reszta · ${zl(solved.restTotal)}`, `do ${low / 100} brakuje ${zl(low - solved.restTotal)}`, solved.rest.map(label), "rest"));
      }
    }
    saved += renderImbus(imbusItems);
    if (saved) summary.textContent += ` · ${priceNote(packagesSum(all), packagesSum(all) - saved)}`;
  }

  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(render, 200);
  }

  function couponSlot(mainButton, question, onRemove) {
    const slot = element("span", "packages-coupon");
    const remove = element("button", "packages-coupon-remove", "✕");
    remove.type = "button";
    remove.title = "Usuń z listy";
    remove.addEventListener("click", () => {
      if (!window.confirm(question)) return;
      onRemove();
      renderCouponRows();
      render();
    });
    slot.append(mainButton, remove);
    return slot;
  }

  function restoreButton(removed, key, label) {
    const node = element("button", "packages-coupon-restore", "↺");
    node.type = "button";
    node.title = `Przywróć usunięte: ${label}`;
    node.addEventListener("click", () => {
      removed.clear();
      save(key, removed);
      if (!active.size && shownLimits().length) {
        active.add(shownLimits().includes(150) ? 150 : shownLimits()[0]);
        save(LIMITS_KEY, active);
      }
      renderCouponRows();
      render();
    });
    return node;
  }

  function renderCouponRows() {
    limitsBox.replaceChildren();
    shownLimits().forEach((value) => {
      const limitButton = element("button", active.has(value) ? "is-active" : "", String(value));
      limitButton.type = "button";
      limitButton.setAttribute("aria-pressed", String(active.has(value)));
      limitButton.addEventListener("click", () => {
        if (active.has(value)) {
          if (active.size === 1) return;
          active.delete(value);
        } else {
          active.add(value);
        }
        save(LIMITS_KEY, active);
        limitButton.classList.toggle("is-active", active.has(value));
        limitButton.setAttribute("aria-pressed", String(active.has(value)));
        render();
      });
      limitsBox.append(
        couponSlot(limitButton, `Usunąć próg ${value} zł z listy kuponów?\n\nWróci po kliknięciu ↺ na końcu wiersza.`, () => {
          removedLimits.add(value);
          save(REMOVED_LIMITS_KEY, removedLimits);
          if (active.delete(value) && !active.size && shownLimits().length) active.add(shownLimits()[0]);
          save(LIMITS_KEY, active);
        }),
      );
    });
    if (removedLimits.size) limitsBox.append(restoreButton(removedLimits, REMOVED_LIMITS_KEY, Array.from(removedLimits).sort((x, y) => x - y).join(", ") + " zł"));

    imbusBox.replaceChildren();
    shownImbus().forEach((coupon) => {
      const stepper = element("span", "packages-imbus-stepper");
      stepper.style.setProperty("--coupon", coupon.color);
      stepper.title = `Kupon ${coupon.pln} zł za ${coupon.points} imbusów, przy zakupach za min. ${imbusMinimum(coupon) / 100} zł - ustaw, ile takich kuponów masz`;
      const minus = element("button", "packages-imbus-step", "−");
      const plus = element("button", "packages-imbus-step", "+");
      const value = element("span", "packages-imbus-value");
      minus.type = "button";
      plus.type = "button";
      minus.setAttribute("aria-label", `Mniej kuponów ${coupon.pln} zł`);
      plus.setAttribute("aria-label", `Więcej kuponów ${coupon.pln} zł`);
      const paint = () => {
        const count = imbusCounts.get(coupon.pln) || 0;
        value.textContent = `${coupon.icon} ${coupon.pln} · ${count}×`;
        stepper.classList.toggle("is-active", count > 0);
        minus.disabled = count <= 0;
      };
      const change = (delta) => {
        const count = Math.max(0, (imbusCounts.get(coupon.pln) || 0) + delta);
        imbusCounts.set(coupon.pln, count);
        saveImbusCounts();
        paint();
        render();
      };
      minus.addEventListener("click", () => change(-1));
      plus.addEventListener("click", () => change(1));
      stepper.append(minus, value, plus);
      paint();
      imbusBox.append(
        couponSlot(stepper, `Usunąć kupon ${coupon.icon} ${coupon.pln} zł za imbusy z listy?\n\nWróci po kliknięciu ↺ na końcu wiersza.`, () => {
          removedImbus.add(coupon.pln);
          save(REMOVED_IMBUS_KEY, removedImbus);
          imbusCounts.set(coupon.pln, 0);
          saveImbusCounts();
        }),
      );
    });
    if (removedImbus.size) imbusBox.append(restoreButton(removedImbus, REMOVED_IMBUS_KEY, Array.from(removedImbus).sort((x, y) => x - y).join(", ") + " zł"));
  }

  renderCouponRows();

  sheetButton.addEventListener("click", loadSheet);
  input.addEventListener("input", schedule);
  document.getElementById("packagesClearButton").addEventListener("click", () => {
    input.value = "";
    render();
    input.focus();
  });
  if (button) {
    button.addEventListener("click", () => {
      render();
      dialog.showModal();
      if (!sheetLoaded) loadSheet();
    });
    return;
  }

  try {
    linkInput.value = localStorage.getItem(SHEET_LINK_KEY) || "";
    const cached = JSON.parse(localStorage.getItem(SHEET_CACHE_KEY) || "null");
    if (cached && Array.isArray(cached.rows)) {
      sheetRows = cached.rows;
      sheetLoaded = true;
      const when = new Date(cached.at).toLocaleString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      sheetStatus.textContent = `💾 ${sheetRows.length} ofert z pamięci · ${when}`;
    }
  } catch {}
  linkInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") loadSheet();
  });
  renderCities();
  renderRows();
  render();
  if (linkInput.value) loadSheet();
})();
