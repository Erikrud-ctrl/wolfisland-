# Kör Trollhättan

Prototyp av ett bilspel i 3D för webbläsaren. Du kör fritt i Trollhättan (centrum, Klaffbron, fallen och kraftverken Hojum och Olidan) och hela vägen till Vargön, 13 km, med hela samhället, idrottsplatsen, smältverket och Hunnebergs bergvägg. Gator, hus, broar, vatten och träd kommer från OpenStreetMap och höjderna från Copernicus. Tio bilar, nitro, och dag, solnedgång, kväll eller natt. Byggt med Three.js (grafik), Rapier (fysik) och Vite.

Det här repot innehöll tidigare Wargöns IK:s träningsapp. Den finns kvar i git-historiken, senast i commit `8da5cc8`.

## Styrning

| | Tangentbord | Pekskärm |
| --- | --- | --- |
| Gas / broms och back | W / S eller pil upp / ned | Knapparna till höger |
| Sväng | A / D eller pil vänster / höger | Pilarna till vänster, steglöst: längre ut ger mer ratt |
| Handbroms | Mellanslag | Handbroms |
| Nitro | Skift eller N | Nitro |
| Ställ tillbaka bilen | R | Bilikonen |
| Byt kamera | C | Kameraikonen |
| Ljud av/på | M | Högtalarikonen |
| Paus, byt bil och inställningar | Esc | Pausikonen |

## Utveckling

```bash
npm install
npm run dev       # utvecklingsserver
npm test          # tester av bilfysik och karta
npm run build     # bygger till dist/
```

Kartan ligger färdig i `public/karta/`, en fil per ruta på 500 x 500 meter. Spelet läser in rutorna runt bilen och släpper dem bakom den. Hämta ny data med:

```bash
pip install pyarrow shapely scipy tifffile imagecodecs
python3 scripts/hamta_karta.py --ny
```

Vägen, vilka rutor som går att köra i och vattennivåerna ställs in överst i skriptet. Vattennivåerna genom fallen (`FORS`) är uppmätta för hand i höjddatan.

`public/konceptbil.glb` görs med `scripts/bygg_konceptbil.mjs`. Hur står överst i filen.

## Struktur

| Fil | Innehåll |
| --- | --- |
| `scripts/hamta_karta.py` | Hämtar OpenStreetMap-data och gör om den till ytor, kanter och hus |
| `src/karta.ts` | Läser kartan, hittar närmaste gata och återställningsplats |
| `src/varld.ts` | Bygger rutorna runt bilen: mark, hus, vatten, lövträd, räcken och kollisionsytor |
| `src/landsbygd.ts` | Järnväg, kraftledningar, kantstolpar, fotbollsplaner och smältverket |
| `src/skog.ts` | Granskogen |
| `src/fjarran.ts` | Landskapet bortom de byggda rutorna |
| `src/delat.ts` | Material och former som rutorna delar |
| `src/terrang.ts` | Markens höjd, och delning av ytor så att allt följer backarna |
| `src/fors.ts` | Fallen: vattenyta, skum, stenar och vattendimma |
| `src/landmarken.ts` | Klaffbron, kyrkan, skyltar, torgens möbler och trafikljus. Fasader för kända hus ställs in överst |
| `src/rekvisita.ts` | Parkerade bilar, cyklar, papperskorgar, affischpelare, elskåp och gatuskyltar |
| `src/ljus.ts` | Dag, solnedgång, kväll och natt: himmel, sol och gatlyktornas sken |
| `src/texturer.ts` | Ritar texturerna i koden och räknar fram reliefen i dem |
| `src/narskugga.ts` | Mörkar vinklar och springor (dator) |
| `src/bilar.ts` | Bilarnas mått, vikt, motor och grepp. Här ändras körkänslan |
| `src/plat.ts` | Räknar fram bilarnas plåt som en mjuk yta av måtten |
| `src/bilkaross.ts` | Glas, lyktor, skarvar, inredning och hjul |
| `src/fysik.ts` | Fjädring, däckgrepp, motor, växellåda och vatten |
| `src/kamera.ts`, `src/styrning.ts`, `src/hud.ts`, `src/ljud.ts` | Kamera, reglage, mätare och minikarta, ljud |

## Vad som är riktigt och vad som är uppskattat

- **Från OpenStreetMap:** gatornas läge, namn och klass, husens form, vatten, broar, övergångsställen, parkeringar, grönytor, utritade träd, bänkar, fontäner och trafikljus.
- **Från Copernicus DEM (cirka 30 m upplösning):** markens höjd och vattennivåerna. Datan mäter även tak och trädkronor. Marken under är därför uträknad och kan avvika några meter, mest i branter.
- **Från ESA WorldCover 2021:** var det är skog och åker där OpenStreetMap saknar uppgift.
- **Förenklat:** broar över andra vägar och över järnvägen är plankorsningar. Bara broar över vatten är byggda.
- **Uppskattat:** hushöjder (saknas för nästan alla hus i datan), fasader, takform, gatubredder, vägmarkeringar, träd i skogsområden, lyktstolpar, butiker och deras namn, parkerade bilar och allt smått på trottoarerna. Landmärkenas detaljer (Klaffbrons balkar och manöverhus, kyrkans torn, skyltar) är fria tolkningar. I verkligheten är fallen oftast torrlagda utom när vatten släpps på.

## Förlagor

Husen runt Drottningtorget (Kårhuset med klocktornet, det vita huset med koppartak, tegelhusen och resecentrumet), takfärgerna, villorna i Vargön och smältverkets silo och skorstenar är formade efter fria foton på Wikimedia Commons, bland andra "Drottninggatan vid Drottningtorget", "Drottningtorget, Trollhättan 02", "Trollhättan Luftaufnahme (2021)", "Vargön från Halleberg 0012" och "Vargön Alloys söderifrån". Fotona ingår inte i spelet. Övriga hus har typiska färger för området, inte sina verkliga.

Körningen är medvetet livligare än verkligheten: mer drag, bättre grepp och hjälp att vrida bilen (`drag`, `GREPP` och girhjälpen i `src/fysik.ts`).

## Utseende

Stilen på ljus, mätare och menyer är inspirerad av webbspelet Getaway in Sthlm. Kod, modeller och logotyp är egna. Texturerna är egna utom fotona i `public/bild`, se nedan. Typsnitt: Sofia Sans Extra Condensed och Familjen Grotesk, båda under SIL Open Font License 1.1.

## Foton

`lov.webp` och `gras.jpg` kommer från [ez-tree](https://github.com/dgreenheck/ez-tree), © 2024 Daniel Greenheck, MIT-licens (texten finns i `public/bild/LICENS-ez-tree.txt`). `bark.jpg` är [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) från Poly Haven, CC0. Även `asfalt` (Asphalt 04), `plattor` (Concrete Pavement), `tegel` (Red Brick), `grus` (Rocky Trail), `skogsmark` (Forest Leaves 02) och `berg` (Mossy Rock) med tillhörande relief kommer från [Poly Haven](https://polyhaven.com), CC0. Alla är nedskalade och färgjusterade.

## Kartdata

© [OpenStreetMaps bidragsgivare](https://www.openstreetmap.org/copyright), licens ODbL 1.0. Datan hämtas via [Overture Maps Foundation](https://overturemaps.org/). Källangivelsen måste finnas kvar synligt i spelet. `public/karta/` är en bearbetad databas från OpenStreetMap och omfattas av samma licens.

Höjder: Copernicus DEM GLO-30. © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

Skog och åker: © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Bearbetat.

## Konceptbilen

[CarConcept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) © 2024 Darmstadt Graphics Group GmbH, modell och texturer av Eric Chadwick, från en CC0-modell av Unity Fan. Licens [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Ändringar: logotyper borttagna, delar ihopslagna, förenklad och komprimerad.
