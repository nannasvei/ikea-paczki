# ikea-paczki

![Podział kwot na paczki](docs/screenshot.png)

**Strona:** https://nannasvei.github.io/ikea-paczki/

Układa listę kwot w jak największą liczbę paczek, z których każda przekracza zadany
limit (np. 150 albo 50 zł), i pokazuje, ile trzeba dopłacić. Wszystko liczy się w
przeglądarce — dane nie opuszczają urządzenia.

- **Podział na paczki** — strategie: *Najlepszy wynik* (najwięcej pełnych paczek;
  dokładnie do 20 pozycji poniżej limitu, dla dłuższych list — przybliżenie),
  *Ciasne paczki* (najmniejsze nadwyżki), *Szybki podział* (duże kwoty uzupełniane drobnymi).
- **Minimalna dopłata** — najmniejsza kwota, którą trzeba dołożyć, żeby z tej samej
  listy wyszła jeszcze jedna pełna paczka (nigdy nie więcej niż limit).
- Wiersze mogą zawierać nazwę i ilość, np. `LACK stolik 35,99 zł` albo `2 x 4,99`.
- Wynik przelicza się sam (w tle, w Web Workerze), można go skopiować jako tekst,
  a lista i ustawienia zostają w przeglądarce po odświeżeniu strony.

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
npm test               testy algorytmu (tests/optimizer.test.ts)
```

`app.py` to pierwsza wersja kalkulatora w Streamlit (XI 2025).
