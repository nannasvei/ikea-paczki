"use client";

import { useMemo, useState } from "react";
import { analyze, EXACT_LIMIT, parseAmounts, parseMoney, sum, type Group, type Strategy } from "./optimizer";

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

const money = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
const formatMoney = (cents: number) => money.format(cents / 100);
const pluralRules = new Intl.PluralRules("pl-PL");
const plural = (count: number, one: string, few: string, many: string) => {
  const form = pluralRules.select(count);
  return `${count} ${form === "one" ? one : form === "few" ? few : many}`;
};

function PackageCard({ group, index, limit }: { group: Group; index: number; limit: number }) {
  const total = sum(group);
  const incomplete = total < limit;
  return (
    <article className={`package-card${incomplete ? " incomplete" : ""}`}>
      <div className="package-head">
        <span className="package-number">Paczka {String(index + 1).padStart(2, "0")}{incomplete && <b>Niepełna</b>}</span>
        <strong>{formatMoney(total)}</strong>
      </div>
      <div className="amount-pills">
        {group.map((value, itemIndex) => (
          <span className="amount-pill" key={`${value}-${itemIndex}`}>{formatMoney(value)}</span>
        ))}
      </div>
      <div className="meter"><span style={{ width: `${Math.min(100, (total / limit) * 100)}%` }} /></div>
      <small>{total >= limit ? `${formatMoney(total - limit)} ponad limit` : `${formatMoney(limit - total)} brakuje, aby paczka była pełna`}</small>
    </article>
  );
}

function Results({ groups, limit }: { groups: Group[]; limit: number }) {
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
  const [calculated, setCalculated] = useState(true);

  const parsed = useMemo(() => parseAmounts(raw), [raw]);
  const values = useMemo(() => parsed.items.map(item => item.value), [parsed]);
  const limit = parseMoney(limitText);
  const total = sum(values);
  const theoretical = limit ? Math.floor(total / limit) : 0;
  const analysis = useMemo(
    () => calculated && limit && values.length ? analyze(values, limit, strategy) : null,
    [calculated, values, limit, strategy]
  );
  const groups = analysis?.groups ?? [];
  const completeGroups = useMemo(() => limit ? groups.filter(group => sum(group) >= limit) : [], [groups, limit]);
  const completeGroupCount = completeGroups.length;

  const setLimitPreset = (value: 150 | 50) => {
    setLimitText(`${value},00`);
    setCalculated(false);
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
          <span>Aktualny potencjał</span>
          <strong>{theoretical}</strong>
          <small>paczek z całej sumy</small>
        </div>
      </section>

      <nav className="tabs" aria-label="Widok kalkulatora">
        <button className={activeTab === "groups" ? "active" : ""} onClick={() => setActiveTab("groups")}>Podział na paczki</button>
        <button className={activeTab === "extra" ? "active" : ""} onClick={() => setActiveTab("extra")}>Minimalna dopłata</button>
      </nav>

      <section className="workspace">
        <aside className="control-panel">
          <div className="section-label"><span>01</span> Dane wejściowe</div>
          <label htmlFor="amounts">Kwoty <small>jedna w wierszu</small></label>
          <textarea id="amounts" value={raw} onChange={(event) => { setRaw(event.target.value); setCalculated(false); }} spellCheck={false} />
          <div className="input-meta">
            <span>{plural(values.length, "pozycja", "pozycje", "pozycji")}</span>
            <span>{formatMoney(total)} łącznie</span>
          </div>
          {parsed.invalidLines.length > 0 && (
            <p className="warning">
              Pominięto {parsed.invalidLines.length === 1 ? "wiersz" : "wiersze"} {parsed.invalidLines.slice(0, 8).join(", ")}
              {parsed.invalidLines.length > 8 && ` i ${parsed.invalidLines.length - 8} innych`} — nie rozpoznano kwoty.
            </p>
          )}

          <div className="field-row">
            <div className="limit-field">
              <label htmlFor="package-limit">Limit paczki</label>
              <div className="money-input"><input id="package-limit" value={limitText} onChange={e => { setLimitText(e.target.value); setCalculated(false); }} inputMode="decimal" aria-invalid={!limit} /><span>PLN</span></div>
              {!limit && <p className="warning">Wpisz limit, np. 150 albo 49,99.</p>}
              <div className="limit-presets" aria-label="Szybki wybór limitu">
                {[150, 50].map(value => (
                  <button
                    type="button"
                    className={limit === value * 100 ? "active" : ""}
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
              <div className="strategies">
                <button className={strategy === "optimal" ? "selected" : ""} onClick={() => setStrategy("optimal")}><strong>Najlepszy wynik</strong><small>Najwięcej pełnych paczek</small></button>
                <button className={strategy === "tight" ? "selected" : ""} onClick={() => setStrategy("tight")}><strong>Ciasne paczki</strong><small>Najmniejsze nadwyżki</small></button>
                <button className={strategy === "fast" ? "selected" : ""} onClick={() => setStrategy("fast")}><strong>Szybki podział</strong><small>Duże kwoty + drobne</small></button>
              </div>
            </>
          )}

          <button className="primary" onClick={() => setCalculated(true)} disabled={!values.length || !limit}>
            {activeTab === "groups" ? "Ułóż paczki" : "Znajdź dopłatę"} <span>→</span>
          </button>
          <p className="privacy">Dane nie opuszczają tego urządzenia.</p>
        </aside>

        <section className="results-panel">
          <div className="result-heading">
            <div>
              <p className="eyebrow">WYNIK</p>
              <h2>{activeTab === "groups" ? "Gotowy podział" : "Brakująca kwota"}</h2>
            </div>
            {activeTab === "groups" && analysis && <span className="result-count">{plural(completeGroupCount, "pełna paczka", "pełne paczki", "pełnych paczek")}</span>}
          </div>

          {!calculated ? (
            <div className="empty"><strong>Dane zostały zmienione</strong><span>Uruchom obliczenia, aby odświeżyć wynik.</span></div>
          ) : !analysis || !limit ? (
            <div className="empty"><strong>Brak danych</strong><span>Wklej kwoty i ustaw limit paczki.</span></div>
          ) : activeTab === "groups" ? (
            <>
              <div className="stats">
                <div><span>Wartość</span><strong>{formatMoney(total)}</strong></div>
                <div title="Suma wszystkich kwot podzielona przez limit. Więcej paczek się nie da, ale nie zawsze da się ułożyć aż tyle.">
                  <span>Pełne / teoret. maks.</span><strong>{completeGroupCount} / {theoretical}</strong>
                </div>
                <div><span>Średnio w pełnej paczce</span><strong>{completeGroupCount ? formatMoney(sum(completeGroups.flat()) / completeGroupCount) : "—"}</strong></div>
                <div><span>Dopłata do {analysis.best.count + 1}. paczki</span><strong>{analysis.best.exact ? "" : "≤ "}+ {formatMoney(analysis.best.extra)}</strong></div>
              </div>
              {!analysis.best.exact && strategy === "optimal" && (
                <p className="notice">Lista jest długa, więc wynik jest przybliżony — może dać się ułożyć więcej paczek. Dokładnie liczymy do {EXACT_LIMIT} pozycji poniżej limitu.</p>
              )}
              {strategy !== "optimal" && completeGroupCount < analysis.best.count && (
                <p className="notice">Ta strategia daje {plural(completeGroupCount, "pełną paczkę", "pełne paczki", "pełnych paczek")}, a „Najlepszy wynik” — {analysis.best.count}.</p>
              )}
              {completeGroupCount === 0 && <p className="notice">Suma kwot nie wystarcza na żadną pełną paczkę.</p>}
              <Results groups={groups} limit={limit} />
            </>
          ) : (
            <>
              <div className="extra-result">
                <span>{analysis.best.exact ? "Minimalna dopłata" : "Wystarczy dopłata"}</span>
                <strong>+ {formatMoney(analysis.best.extra)}</strong>
                <p>
                  Ta kwota pozwala utworzyć jeszcze jedną pełną paczkę.
                  {!analysis.best.exact && " Lista jest długa, więc to wynik przybliżony — mniejsza dopłata też może wystarczyć."}
                </p>
                <div><span>{plural(analysis.best.count, "paczka", "paczki", "paczek")}</span><b>→</b><span>{plural(analysis.best.count + 1, "paczka", "paczki", "paczek")}</span></div>
              </div>
              <Results groups={analysis.best.extraGroups} limit={limit} />
            </>
          )}
        </section>
      </section>

      <footer><span>Paczki 50</span><span>Precyzyjne obliczenia co do grosza</span></footer>
    </main>
  );
}
