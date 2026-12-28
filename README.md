# Kör Trollhättan

Prototyp av ett bilspel i 3D för webbläsaren. Du kör fritt i en kvadratkilometer av centrala Trollhättan, med gator, hus, broar, vatten och träd från OpenStreetMap. Byggt med Three.js (grafik), Rapier (fysik) och Vite.

Det här repot innehöll tidigare Wargöns IK:s träningsapp. Den finns kvar i git-historiken, senast i commit `8da5cc8`.

## Styrning

| | Tangentbord | Pekskärm |
| --- | --- | --- |
| Gas / broms och back | W / S eller pil upp / ned | Knapparna till höger |
| Sväng | A / D eller pil vänster / höger | Pilarna till vänster |
| Handbroms | Mellanslag | Handbroms |
| Ställ tillbaka bilen | R | Återställ |
| Byt kamera | C | Kamera |
| Ljud av/på | M | Ljud |
| Byt bil | Esc | Byt bil |

## Utveckling

```bash
npm install
npm run dev       # utvecklingsserver
npm test          # tester av bilfysik och karta
npm run build     # bygger till dist/
```

Kartan ligger färdig i `public/karta.json`. Hämta ny data med:

```bash
pip install pyarrow shapely
python3 scripts/hamta_karta.py --ny
```

Området ändras med `LON0` och `LAT0` överst i skriptet.

## Struktur

| Fil | Innehåll |
| --- | --- |
| `scripts/hamta_karta.py` | Hämtar OpenStreetMap-data och gör om den till ytor, kanter och hus |
| `src/karta.ts` | Läser kartan, hittar närmaste gata och återställningsplats |
| `src/varld.ts` | Bygger staden: mark, hus, vatten, träd, räcken och kollisionsytor |
| `src/texturer.ts` | Ritar alla texturer i koden |
| `src/bilar.ts` | Bilarnas mått, vikt, motor och grepp. Här ändras körkänslan |
| `src/bilkaross.ts` | Bygger bilarnas utseende av måtten |
| `src/fysik.ts` | Fjädring, däckgrepp, motor, växellåda och vatten |
| `src/kamera.ts`, `src/styrning.ts`, `src/hud.ts`, `src/ljud.ts` | Kamera, reglage, mätare och minikarta, ljud |

## Vad som är riktigt och vad som är uppskattat

- **Från OpenStreetMap:** gatornas läge, namn och klass, husens form, vatten, broar, övergångsställen, parkeringar, grönytor och utritade träd.
- **Uppskattat:** hushöjder (saknas för nästan alla hus i datan), fasader, takform, gatubredder, vägmarkeringar, träd i skogsområden och lyktstolpar. Marken är helt platt.

## Kartdata

© [OpenStreetMaps bidragsgivare](https://www.openstreetmap.org/copyright), licens ODbL 1.0. Datan hämtas via [Overture Maps Foundation](https://overturemaps.org/). Källangivelsen måste finnas kvar synligt i spelet. `public/karta.json` är en bearbetad databas från OpenStreetMap och omfattas av samma licens.
