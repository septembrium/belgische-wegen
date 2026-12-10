# Belgische wegen

De geschiedenis van Belgische straten op een tijdslijn, met historische kaarten, luchtfoto's en bronnen. De eerste straat is de Ringlaan in Opwijk.

Het is een statische site zonder build-stap: `index.html`, `css/`, `js/` en `data/`.

## Lokaal bekijken

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Online zetten

Ga naar GitHub → Settings → Pages en kies **Deploy from a branch**, met branch `main` en map `/ (root)`.

## Wat de site live ophaalt

- **Historische kaarten:** WMS van Digitaal Vlaanderen. Ferraris, Atlas der Buurtwegen, Popp en Vandermaelen komen uit `HISTCART`, de luchtfoto's van 1971 tot vandaag uit `OKZ` en `OMW`. De lagen staan in `data/layers.json`.
- **Huidig straattracé:** OpenStreetMap, via de Overpass API.
- **Coördinaten van adressen:** Vlaams adressenregister (`adresmatch`). Lambert 72 wordt in de browser omgerekend.

Coördinaten en tracés worden in de browser bewaard (localStorage). Er staat dus niets van in de repo.

## Een straat toevoegen

1. Voeg een regel toe in `data/streets.json`.
2. Maak `data/streets/<gemeente>-<straat>.json` aan, naar het voorbeeld van `opwijk-ringlaan.json`.

### Regels voor gebeurtenissen

| veld | betekenis |
|---|---|
| `year` | jaartal, gebruikt voor sorteren en voor de kaartlaag |
| `date` | optioneel, ISO-datum (`2016-01-29`) |
| `dateLabel` | hoe de datum getoond wordt (`ca. 1841`, `okt.–nov. 2017`) |
| `type` | `kaart` voor een kaartmoment, anders leeg |
| `layer` | optioneel, id uit `layers.json` die bij deze gebeurtenis hoort |
| `place` | optioneel, sleutel uit `places` (straat + huisnummer) |
| `places.*.latlon` | optioneel, `[lat, lon]` voor een plek zonder huisnummer (kapel, kruispunt) |
| `certainty` | `bevestigd`, `onzeker` of `kaart` |
| `sources` | **verplicht**, minstens één bron met `title`, `publisher`, `url` en `accessed` |

Spelregels:

- **Geen feit zonder bron.** Wat niet hard te maken is, wordt `onzeker` of komt bij `openQuestions`.
- **Teksten zijn eigen samenvattingen.** Geen overgenomen alinea's.
- **Foto's** alleen met een open licentie, met fotograaf en licentie erbij. Voor de rest een link naar de bron.
