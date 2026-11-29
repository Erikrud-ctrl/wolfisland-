# Stadsbyggare – designplan (utkast 1)

Ett stadsbyggarspel i stil med Cities: Skylines, för mobil och surfplatta.

## Beslut hittills

| Område | Val |
|---|---|
| Plattform | Webbspel/PWA (HTML5, TypeScript, Canvas). Läggs på hemskärmen, fungerar offline |
| Vy | Isometrisk 2D |
| Stil | Realistisk, ritad i kod (stiliserat realistiskt, inte fotorealistiskt) |
| Karta | Växande: start liten, köp fler rutor allt eftersom |
| Styrning | Dra = flytta, nyp = zoom, verktygsfält längst ned |
| Läge | Sandlåda, autospar lokalt |
| Språk | Svenska |
| Extra | Dag/natt, väder, ljud/musik. Katastrofer som valbar inställning |

## Spelets delar

1. **Karta och kamera**: rutnät, terräng (gräs, vatten, skog), isometrisk rendering, pan/zoom med touch.
2. **Vägar**: dra för att bygga, olika vägtyper, korsningar, rivning.
3. **Zoner**: bostäder, handel, industri. Tre täthetsnivåer. Byggnader växer upp av sig själva när zonen har väg, el och vatten.
4. **El och vatten**: kraftverk, vattentorn/pump, ledningar. Byggnader utan försörjning växer inte eller överges.
5. **Ekonomi**: budget, skattesats per zontyp, intäkter och utgifter per månad, lån. Pengar styr vad man kan bygga.
6. **Invånare och efterfrågan**: efterfrågemätare (bostad/handel/industri), invånare flyttar in och ut, nöjdhet.
7. **Service**: brandkår, polis, skola, sjukhus med räckvidd. Påverkar nöjdhet och risker.
8. **Trafik**: fordon på vägar, köer, enkel vägval (kortaste väg). Trafikstockning sänker nöjdhet.
9. **Växande karta**: köp angränsande rutor mot pengar.
10. **Dag/natt och väder**: ljus som skiftar, regn, snö. Rent visuellt.
11. **Ljud och musik**: byggljud, trafik, bakgrundsmusik, av/på i inställningar.
12. **Katastrofer (valbart)**: bränder, strömavbrott, sjukdom. Av/på vid ny stad och i inställningar.
13. **Spara/ladda**: autospar i `localStorage`/IndexedDB, flera sparplatser.

## Byggordning (förslag)

| Steg | Innehåll | Resultat |
|---|---|---|
| 1 | Karta, terräng, kamera med touch | Man kan flytta och zooma över en karta |
| 2 | Vägar och rivning | Man kan bygga vägnät |
| 3 | Zoner och växande byggnader | Staden börjar leva |
| 4 | El och vatten | Försörjning styr tillväxt |
| 5 | Ekonomi, budget, efterfrågan | Spelet får mål och begränsning |
| 6 | Service och trafik | Djup i spelandet |
| 7 | Växande karta, spara/ladda | Komplett sandlåda |
| 8 | Dag/natt, väder, ljud | Atmosfär |
| 9 | Katastrofer (valbart) | Extra utmaning |
| 10 | PWA, offline, finslipning för surfplatta | Klart att installera |

Varje steg ska kunna spelas och testas på mobil innan nästa påbörjas.

## Tekniska val

- **Språk/verktyg**: TypeScript + Vite, rendering med Canvas 2D (WebGL om prestanda kräver).
- **Prestanda**: rita bara synliga rutor, cacha byggnader som förrenderade bilder (sprites skapade i kod vid start).
- **Simulering**: fast tick (t.ex. 1 gång/sekund speltid), skild från ritning.
- **Mål**: 60 fps på en mellanklasstelefon, kartor upp till 128x128 rutor.

## Frågor som återstår

- Hur komplex ska trafiken vara (enkla bilar eller fullt vägval med köer)?
- Vilka byggnadstyper ska finnas i version 1?
- Ska spelet ha tidshastigheter (paus, 1x, 2x, 3x)?
- Ska staden kunna döpas och ha en borgmästare/profil?
- Var ska spelet ligga: egen mapp i detta repo eller eget repo?
