"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EXACT_LIMIT, parseAmounts, parseMoney, sum, type Group, type Item, type Strategy } from "./optimizer";
import { useAnalysis } from "./useAnalysis";

const SAMPLE = `35,99 zł
35,00 zł
35,99 zł
21,99 zł
39,99 zł
44,99 zł
25,99 zł
4,00 zł
3,99 zł
29,99 zł
24,99 zł
12,99 zł`;

/** Po tylu ms od ostatniego naciśnięcia klawisza wynik przelicza się sam. */
const TYPING_DELAY = 350;
const STORAGE_KEY = "ikea-paczki";

const money = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
const formatMoney = (cents: number) => money.format(cents / 100);
const pluralRules = new Intl.PluralRules("pl-PL");
const plural = (count: number, one: string, few: string, many: string) => {
  const form = pluralRules.select(count);
  return `${count} ${form === "one" ? one : form === "few" ? few : many}`;
};

type Entry = { value: number; name: string; line?: number; extra?: boolean };

/** Przypisuje kwotom z paczek wiersze z listy (równe kwoty są wymienne) i oznacza dopłatę. */
function labelGroups(groups: Group[], items: Item[], extra?: { value: number; groupIndex: number }): Entry[][] {
  const pool = new Map<number, Item[]>();
  for (const item of items) {
    const same = pool.get(item.value);
    if (same) same.push(item);
    else pool.set(item.value, [item]);
  }
  return groups.map((group, groupIndex) => {
    let extraLeft = extra?.groupIndex === groupIndex;
    return group.map(value => {
      if (extraLeft && value === extra!.value) {
        extraLeft = false;
        return { value, name: "Dopłata", extra: true };
      }
      const item = pool.get(value)?.shift();
      return { value, name: item?.name ?? "", line: item?.line };
    });
  });
}

function describe(groups: Entry[][], limit: number): string {
  return groups.map((group, index) => {
    const total = sum(group.map(entry => entry.value));
    const head = `Paczka ${index + 1} — ${formatMoney(total)}${total < limit ? " (niepełna)" : ""}`;
    return [head, ...group.map(entry => `  ${entry.name ? `${entry.name} — ` : ""}${formatMoney(entry.value)}`)].join("\n");
  }).join("\n\n");
}

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  }
}

function PackageCard({ group, index, limit }: { group: Entry[]; index: number; limit: number }) {
  const total = sum(group.map(entry => entry.value));
  const incomplete = total < limit;
  return (
    <article className={`package-card${incomplete ? " incomplete" : ""}`}>
      <div className="package-head">
        <span className="package-number">Paczka {String(index + 1).padStart(2, "0")}{incomplete && <b>Niepełna</b>}</span>
        <strong>{formatMoney(total)}</strong>
      </div>
      <div className="amount-pills">
        {group.map((entry, itemIndex) => (
          <span
            className={`amount-pill${entry.extra ? " extra" : ""}`}
            key={`${entry.value}-${itemIndex}`}
            title={entry.line ? `Wiersz ${entry.line}` : undefined}
          >
            {entry.name && <em>{entry.name}</em>}
            {formatMoney(entry.value)}
          </span>
        ))}
      </div>
      <div className="meter"><span style={{ width: `${Math.min(100, (total / limit) * 100)}%` }} /></div>
      <small>{total === limit ? "Równo limit" : total > limit ? `${formatMoney(total - limit)} ponad limit` : `${formatMoney(limit - total)} brakuje, aby paczka była pełna`}</small>
    </article>
  );
}

function Results({ groups, limit }: { groups: Entry[][]; limit: number }) {
  return (
    <div className="package-grid">
      {groups.map((group, index) => <PackageCard key={index} group={group} index={index} limit={limit} />)}
    </div>
  );
}

export default function Home() {
  const [raw, setRaw] = useState(SAMPLE);
  const [limitText, setLimitText] = useState("150,00");
  const [activeTab, setActiveTab] = useState<"groups" | "extra">("groups");
  const [strategy, setStrategy] = useState<Strategy>("optimal");
  // Wpisywany tekst trafia do obliczeń z opóźnieniem, przycisk i skróty — od razu.
  const [committed, setCommitted] = useState({ raw, limitText });
  const resultsRef = useRef<HTMLElement>(null);
  const [restored, setRestored] = useState(false);
  const [copied, setCopied] = useState(false);

  // Lista i ustawienia zostają w tej przeglądarce po odświeżeniu strony.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (saved && typeof saved.raw === "string" && typeof saved.limitText === "string") {
        setRaw(saved.raw);
        setLimitText(saved.limitText);
        setCommitted({ raw: saved.raw, limitText: saved.limitText });
        if (["optimal", "tight", "fast"].includes(saved.strategy)) setStrategy(saved.strategy);
        if (saved.activeTab === "groups" || saved.activeTab === "extra") setActiveTab(saved.activeTab);
      }
    } catch {
      // brak dostępu do localStorage — zostaje przykład
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ raw, limitText, strategy, activeTab }));
    } catch {
      // zapis jest tylko wygodą
    }
  }, [restored, raw, limitText, strategy, activeTab]);

  useEffect(() => {
    const timer = setTimeout(() => setCommitted({ raw, limitText }), TYPING_DELAY);
    return () => clearTimeout(timer);
  }, [raw, limitText]);

  const parsed = useMemo(() => parseAmounts(raw), [raw]);
  const values = useMemo(() => parsed.items.map(item => item.value), [parsed]);
  const limit = parseMoney(limitText);
  const total = sum(values);
  const theoretical = limit ? Math.floor(total / limit) : 0;

  const request = useMemo(() => {
    const items = parseAmounts(committed.raw).items;
    const committedLimit = parseMoney(committed.limitText);
    return items.length && committedLimit ? { values: items.map(item => item.value), items, limit: committedLimit, strategy } : null;
  }, [committed, strategy]);
  const { shown, pending: computing } = useAnalysis(request);
  const pending = computing || committed.raw !== raw || committed.limitText !== limitText;

  const groups = shown?.analysis.groups ?? [];
  const shownLimit = shown?.request.limit ?? 1;
  const completeGroups = groups.filter(group => sum(group) >= shownLimit);
  const completeGroupCount = completeGroups.length;
  const best = shown?.analysis.best;
  const labeled = useMemo(() => {
    if (!shown) return [];
    const { analysis, request: { items } } = shown;
    return activeTab === "groups"
      ? labelGroups(analysis.groups, items)
      : labelGroups(analysis.best.extraGroups, items, { value: analysis.best.extra, groupIndex: analysis.best.extraGroupIndex });
  }, [shown, activeTab]);

  const status = pending || !shown || !best ? ""
    : activeTab === "groups" ? `Wynik: ${plural(completeGroupCount, "pełna paczka", "pełne paczki", "pełnych paczek")}.`
    : `Minimalna dopłata: ${formatMoney(best.extra)}.`;

  const copyResult = async () => {
    if (!shown || !best) return;
    const intro = activeTab === "extra" ? `Dopłata: + ${formatMoney(best.extra)}\n\n` : "";
    await copyToClipboard(intro + describe(labeled, shownLimit));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const setLimitPreset = (value: 150 | 50) => {
    const text = `${value},00`;
    setLimitText(text);
    setCommitted({ raw, limitText: text });
  };

  const showResults = () => {
    setCommitted({ raw, limitText });
    const panel = resultsRef.current;
    if (panel && panel.getBoundingClientRect().top > window.innerHeight * 0.6) {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#" aria-label="Paczki 50 — strona główna">
          <span className="brand-mark">50</span>
          <span>Paczki</span>
        </a>
        <div className="header-status"><span /> Obliczenia lokalne</div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">GRUPOWANIE KWOT</p>
          <h1>Więcej pełnych paczek.<br /><em>Mniej zgadywania.</em></h1>
          <p className="hero-copy">Wklej kwoty, ustaw próg i od razu zobacz najlepszy podział. Wszystko liczy się w Twojej przeglądarce.</p>
        </div>
        <div className="hero-badge">
          <span>Teoretyczne maksimum</span>
          <strong>{theoretical}</strong>
          <small>paczek z całej sumy</small>
        </div>
      </section>

      <nav className="tabs" aria-label="Widok kalkulatora" role="tablist">
        <button role="tab" aria-selected={activeTab === "groups"} aria-controls="results" className={activeTab === "groups" ? "active" : ""} onClick={() => setActiveTab("groups")}>Podział na paczki</button>
        <button role="tab" aria-selected={activeTab === "extra"} aria-controls="results" className={activeTab === "extra" ? "active" : ""} onClick={() => setActiveTab("extra")}>Minimalna dopłata</button>
      </nav>

      <section className="workspace">
        <aside className="control-panel">
          <div className="section-label"><span>01</span> Dane wejściowe</div>
          <label htmlFor="amounts">Kwoty <small>jedna w wierszu</small></label>
          <textarea
            id="amounts"
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
            spellCheck={false}
            aria-describedby={parsed.invalidLines.length ? "amounts-warning" : undefined}
            placeholder={"35,99 zł\nLACK stolik 49,99 zł\n2 x 4,99"}
          />
          <div className="input-meta">
            <span>{plural(values.length, "pozycja", "pozycje", "pozycji")} · {formatMoney(total)} łącznie</span>
            <span className="input-actions">
              <button type="button" onClick={() => setRaw(SAMPLE)}>Przykład</button>
              <button type="button" onClick={() => setRaw("")} disabled={!raw}>Wyczyść</button>
            </span>
          </div>
          {parsed.invalidLines.length > 0 && (
            <p className="warning" id="amounts-warning">
              Pominięto {parsed.invalidLines.length === 1 ? "wiersz" : "wiersze"} {parsed.invalidLines.slice(0, 8).join(", ")}
              {parsed.invalidLines.length > 8 && ` i ${parsed.invalidLines.length - 8} innych`} — nie rozpoznano kwoty.
            </p>
          )}

          <div className="field-row">
            <div className="limit-field">
              <label htmlFor="package-limit">Limit paczki</label>
              <div className="money-input"><input id="package-limit" value={limitText} onChange={e => setLimitText(e.target.value)} inputMode="decimal" aria-invalid={!limit} aria-describedby={limit ? undefined : "limit-error"} /><span>PLN</span></div>
              {!limit && <p className="warning" id="limit-error">Wpisz limit, np. 150 albo 49,99.</p>}
              <div className="limit-presets" aria-label="Szybki wybór limitu">
                {[150, 50].map(value => (
                  <button
                    type="button"
                    className={limit === value * 100 ? "active" : ""}
                    aria-pressed={limit === value * 100}
                    onClick={() => setLimitPreset(value as 150 | 50)}
                    key={value}
                  >
                    {value} PLN
                  </button>
                ))}
              </div>
            </div>
          </div>

          {activeTab === "groups" && (
            <>
              <div className="section-label second"><span>02</span> Strategia</div>
              <div className="strategies" role="group" aria-label="Strategia">
                <button aria-pressed={strategy === "optimal"} className={strategy === "optimal" ? "selected" : ""} onClick={() => setStrategy("optimal")}><strong>Najlepszy wynik</strong><small>Najwięcej pełnych paczek</small></button>
                <button aria-pressed={strategy === "tight"} className={strategy === "tight" ? "selected" : ""} onClick={() => setStrategy("tight")}><strong>Ciasne paczki</strong><small>Najmniejsze nadwyżki</small></button>
                <button aria-pressed={strategy === "fast"} className={strategy === "fast" ? "selected" : ""} onClick={() => setStrategy("fast")}><strong>Szybki podział</strong><small>Duże kwoty + drobne</small></button>
              </div>
            </>
          )}

          <button className="primary" onClick={showResults} disabled={!values.length || !limit}>
            {activeTab === "groups" ? "Ułóż paczki" : "Znajdź dopłatę"} <span>→</span>
          </button>
          <p className="privacy">Wynik przelicza się sam. Dane nie opuszczają tego urządzenia.</p>
        </aside>

        <section className={`results-panel${pending && shown ? " stale" : ""}`} ref={resultsRef} aria-busy={pending} id="results" role="tabpanel">
          <p className="sr-only" aria-live="polite">{status}</p>
          <div className="result-heading">
            <div>
              <p className="eyebrow">WYNIK</p>
              <h2>{activeTab === "groups" ? "Gotowy podział" : "Brakująca kwota"}</h2>
            </div>
            <div className="result-actions">
              {pending && shown ? <span className="result-count">Liczę…</span>
                : activeTab === "groups" && shown && <span className="result-count">{plural(completeGroupCount, "pełna paczka", "pełne paczki", "pełnych paczek")}</span>}
              {shown && !pending && <button type="button" className="copy-button" onClick={copyResult}>{copied ? "Skopiowano ✓" : "Kopiuj podział"}</button>}
            </div>
          </div>

          {!values.length ? (
            <div className="empty"><strong>Brak kwot</strong><span>Wklej kwoty, jedną w wierszu.</span></div>
          ) : !limit ? (
            <div className="empty"><strong>Brak limitu</strong><span>Wpisz limit paczki, np. 150.</span></div>
          ) : !shown || !best ? (
            <div className="empty"><strong>Liczę…</strong><span>Układam paczki.</span></div>
          ) : activeTab === "groups" ? (
            <>
              <div className="stats">
                <div><span>Wartość</span><strong>{formatMoney(sum(shown.request.values))}</strong></div>
                <div title="Suma wszystkich kwot podzielona przez limit. Więcej paczek się nie da, ale nie zawsze da się ułożyć aż tyle.">
                  <span>Pełne / teoret. maks.</span><strong>{completeGroupCount} / {Math.floor(sum(shown.request.values) / shownLimit)}</strong>
                </div>
                <div><span>Średnio w pełnej paczce</span><strong>{completeGroupCount ? formatMoney(sum(completeGroups.flat()) / completeGroupCount) : "—"}</strong></div>
                <div><span>Dopłata do {best.count + 1}. paczki</span><strong>{best.exact ? "" : "≤ "}+ {formatMoney(best.extra)}</strong></div>
              </div>
              {!best.exact && shown.request.strategy === "optimal" && (
                <p className="notice">Lista jest długa, więc wynik jest przybliżony — może dać się ułożyć więcej paczek. Dokładnie liczymy do {EXACT_LIMIT} pozycji poniżej limitu.</p>
              )}
              {shown.request.strategy !== "optimal" && completeGroupCount < best.count && (
                <p className="notice">Ta strategia daje {plural(completeGroupCount, "pełną paczkę", "pełne paczki", "pełnych paczek")}, a „Najlepszy wynik” — {best.count}.</p>
              )}
              {completeGroupCount === 0 && <p className="notice">Suma kwot nie wystarcza na żadną pełną paczkę.</p>}
              <Results groups={labeled} limit={shownLimit} />
            </>
          ) : (
            <>
              <div className="extra-result">
                <span>{best.exact ? "Minimalna dopłata" : "Wystarczy dopłata"}</span>
                <strong>+ {formatMoney(best.extra)}</strong>
                <p>
                  Ta kwota pozwala utworzyć jeszcze jedną pełną paczkę — poniżej jest oznaczona w podziale.
                  {!best.exact && " Lista jest długa, więc to wynik przybliżony — mniejsza dopłata też może wystarczyć."}
                </p>
                <div><span>{plural(best.count, "paczka", "paczki", "paczek")}</span><b>→</b><span>{plural(best.count + 1, "paczka", "paczki", "paczek")}</span></div>
              </div>
              <Results groups={labeled} limit={shownLimit} />
            </>
          )}
        </section>
      </section>

      <footer><span>Paczki 50</span><span>Precyzyjne obliczenia co do grosza</span></footer>
    </main>
  );
}
