# ikea-paczki

![Podział kwot na paczki](docs/screenshot.png)

**Strona:** https://nannasvei.github.io/ikea-paczki/

Układa listę kwot w jak największą liczbę paczek, z których każda przekracza zadany
limit (np. 150 albo 50 zł), i pokazuje, ile trzeba dopłacić. Wszystko liczy się w
przeglądarce — dane nie opuszczają urządzenia.

- **Podział na paczki** — strategie: *Najlepszy wynik* (dokładnie, do 18 pozycji),
  *Ciasne paczki* (najmniejsze nadwyżki), *Szybki podział* (dla długich list).
- **Minimalna dopłata** — najmniejsza kwota (do podanego maksimum), którą trzeba
  dołożyć, żeby z tej samej listy wyszła jeszcze jedna pełna paczka.

## Publikacja

Każde wysłanie zmian na `main` buduje i publikuje stronę automatycznie
(`.github/workflows/pages.yml` → `npm run build:pages`). Ścieżki w zbudowanej stronie
są względne (`base: "./"` w `vite.pages.config.ts`), więc działa pod każdą nazwą repo.

## Lokalnie

Wymaga Node.js (`winget install -e --id OpenJS.NodeJS`).

```
npm install
npm run dev            podgląd z przeładowaniem
npm run build:pages    wersja do publikacji → pages-dist/
```

`app.py` to pierwsza wersja kalkulatora w Streamlit (XI 2025).
