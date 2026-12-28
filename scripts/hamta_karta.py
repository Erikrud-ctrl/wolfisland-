"""Hämtar OpenStreetMap-data för centrala Trollhättan och bygger public/karta.json.

Datan hämtas från Overture Maps öppna arkiv, som innehåller OpenStreetMap i
filformat som går att läsa områdesvis. Bara objekt vars källa är OpenStreetMap
används. Licens: ODbL, © OpenStreetMaps bidragsgivare.

Kör:  pip install pyarrow shapely && python3 scripts/hamta_karta.py
Hämtade råfiler cachas i mappen .kartcache.
"""
import json
import math
import os
import re
import sys
import urllib.request
import zlib
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely
from shapely import wkb
from shapely.geometry import LineString, Point, box
from shapely.ops import substring, unary_union
from shapely.strtree import STRtree

ROT = Path(__file__).resolve().parent.parent
CACHE = ROT / '.kartcache'
LON0, LAT0 = 12.28835, 58.28395  # mitten av spelområdet
HALV = 500  # spelområdet är 1000 x 1000 m
KULISS = 250  # extra meter utanför, bara som bakgrund
KX = 111320 * math.cos(math.radians(LAT0))
KY = 111412
BUCKET = 'overturemaps-us-west-2'

TYPER = {
    'water': 'base', 'land': 'base', 'land_use': 'base', 'infrastructure': 'base',
    'segment': 'transportation', 'building': 'buildings',
}


def senaste_utgava():
    url = f'https://{BUCKET}.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/&delimiter=/'
    xml = urllib.request.urlopen(url, timeout=30).read().decode()
    return sorted(re.findall(r'<Prefix>release/([\d.\-]+)/</Prefix>', xml))[-1]


def hamta():
    CACHE.mkdir(exist_ok=True)
    saknas = [t for t in TYPER if not (CACHE / f'{t}.parquet').exists()]
    if not saknas:
        return
    utgava = senaste_utgava()
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY'))
    d = HALV + KULISS + 100
    x0, x1, y0, y1 = LON0 - d / KX, LON0 + d / KX, LAT0 - d / KY, LAT0 + d / KY
    f = ((pc.field('bbox', 'xmin') < x1) & (pc.field('bbox', 'xmax') > x0)
         & (pc.field('bbox', 'ymin') < y1) & (pc.field('bbox', 'ymax') > y0))
    for t in saknas:
        data = ds.dataset(f'{BUCKET}/release/{utgava}/theme={TYPER[t]}/type={t}/', filesystem=s3, format='parquet')
        tabell = data.to_table(filter=f)
        pq.write_table(tabell, CACHE / f'{t}.parquet')
        print('hämtade', t, tabell.num_rows, 'från', utgava)


def las(t):
    ut = []
    for r in pq.read_table(CACHE / f'{t}.parquet').to_pylist():
        if r['sources'][0]['dataset'] != 'OpenStreetMap':
            continue
        g = shapely.transform(wkb.loads(r['geometry']), lambda a: (a - [LON0, LAT0]) * [KX, KY])
        r['g'] = g if g.is_valid else g.buffer(0)
        r['namn'] = (r['names'] or {}).get('primary')
        r['taggar'] = dict(r.get('source_tags') or [])
        ut.append(r)
    return ut


# Körbanans bredd i meter: (dubbelriktad, enkelriktad)
BREDD = {
    'trunk': (9, 7), 'secondary': (8, 6.5), 'tertiary': (7.5, 5.5), 'unclassified': (6.5, 4.5),
    'residential': (6.5, 4.5), 'living_street': (5.5, 4.5), 'service': (4.2, 3.6),
}
MED_TROTTOAR = {'trunk', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'}
GANG = {'pedestrian': 6, 'footway': 2.4, 'path': 2.4, 'cycleway': 2.6, 'steps': 2.2}
TROTTOAR = 2.6


def flagga(r, namn):
    return [f for f in (r['road_flags'] or []) if namn in (f['values'] or [])]


def enkelriktad(r):
    for a in r['access_restrictions'] or []:
        w = a.get('when') or {}
        if a['access_type'] == 'denied' and w.get('heading') == 'backward' and not w.get('mode') and not w.get('using'):
            return True
    return False


def ytor(g, min_area=0.4):
    """Alla polygoner i en geometri, som listor av ringar i heltal centimeter."""
    ut = []
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type != 'Polygon' or p.area < min_area:
            continue
        ringar = []
        for ring in [p.exterior, *p.interiors]:
            rk = ring.coords[:-1]
            if len(rk) >= 3:
                ringar.append(platta(rk))
        ut.append(ringar)
    return ut


def platta(punkter):
    return [round(v * 100) for p in punkter for v in p[:2]]


def linjer(g, min_langd=0.3):
    if g.is_empty:
        return []
    if g.geom_type == 'MultiLineString':
        g = shapely.line_merge(g)
    return [platta(d.coords) for d in getattr(g, 'geoms', [g]) if d.geom_type == 'LineString' and d.length > min_langd]


def slump(r):
    return (zlib.crc32(r['id'].encode()) % 1000) / 1000


def hus(r, centrum):
    """Bestämmer husets typ, antal våningar och höjd. OSM saknar oftast höjd, så den uppskattas."""
    k, u, area, s = r['class'], r['subtype'], r['g'].area, slump(r)
    if k in ('roof', 'shelter', 'carport'):
        return 'tak', 1, 3.0
    if k in ('garage', 'garages', 'shed') or (k is None and area < 45):
        typ, v = 'garage', 1
    elif k in ('church', 'chapel') or u == 'religious':
        typ, v = 'kyrka', 3
    elif k in ('house', 'detached', 'terrace') or (k is None and u is None and area < 190 and not centrum):
        typ, v = 'villa', 2
    elif u == 'industrial' or k in ('warehouse', 'supermarket', 'sports_hall'):
        typ, v = 'hall', 2
    elif u in ('education', 'medical', 'civic', 'entertainment', 'transportation'):
        typ, v = 'offentlig', 3
    elif k in ('hotel',):
        typ, v = 'kontor', 5
    elif u == 'commercial' or (k is None and area > 2600):
        typ, v = 'kontor', 3
    elif centrum:
        typ, v = 'stenhus', 3 if s < 0.45 else 4
    else:
        typ, v = 'flerbostad', 3 if s < 0.6 else 4
    v = r['num_floors'] or v
    vh = {'garage': 2.6, 'villa': 2.8, 'hall': 3.8, 'kyrka': 3.6, 'offentlig': 3.4, 'kontor': 3.5}.get(typ, 3.1)
    return typ, v, r['height'] or round(v * vh + (0.9 if typ in ('stenhus', 'kontor') else 0.3), 2)


def bygg():
    ram = box(-HALV - KULISS, -HALV - KULISS, HALV + KULISS, HALV + KULISS)
    karna = box(-HALV, -HALV, HALV, HALV)
    seg = [r for r in las('segment') if r['g'].intersects(ram)]
    mark = las('land_use')
    land = las('land')
    infra = las('infrastructure')
    byggnader = [r for r in las('building') if r['g'].intersects(ram) and r['g'].area > 6 and not r['is_underground']]

    vatten = unary_union([r['g'] for r in las('water') if 'Polygon' in r['g'].geom_type and r['class'] != 'swimming_pool'])
    vatten = vatten.difference(unary_union([r['g'] for r in land if r['class'] == 'islet' and 'Polygon' in r['g'].geom_type]))
    vatten = vatten.intersection(ram).simplify(0.25).buffer(0)

    # --- Vägar -----------------------------------------------------------
    vagar, gang, over = [], [], []
    for r in seg:
        if r['subtype'] != 'road' or flagga(r, 'is_tunnel'):
            continue
        g = r['g'].intersection(ram)
        if g.is_empty or g.length < 0.5:
            continue
        k = r['class']
        if k in BREDD:
            enkel = enkelriktad(r)
            b = BREDD[k][enkel]
            if r.get('subclass') == 'parking_aisle':
                b = 5.5
            vagar.append(dict(k=k, namn=r['namn'], g=g, b=b, enkel=enkel, noder=r['connectors'], hel=r['g']))
        elif k in GANG:
            gang.append(dict(k=k, g=g, b=GANG[k], sub=r.get('subclass'), namn=r['namn']))
        else:
            continue
        # Där en väg går över vatten finns en bro
        bro = g.intersection(vatten.buffer(1.5))
        if g.intersection(vatten).length > 2:
            extra = TROTTOAR if k in MED_TROTTOAR else 0.4
            b = BREDD[k][enkelriktad(r)] if k in BREDD else GANG[k]
            over.append(bro.buffer(b / 2 + extra, cap_style='flat'))

    brodack = unary_union(over)
    torrt = ram.difference(vatten)
    framkomligt = torrt.union(brodack)
    # Avrundade gathörn: vidga och krymp tillbaka
    vagyta = unary_union([v['g'].buffer(v['b'] / 2) for v in vagar]).buffer(2.2).buffer(-2.2)
    parkering = unary_union([
        r['g'] for r in infra
        if r['class'] == 'parking' and 'Polygon' in r['g'].geom_type
        and r['taggar'].get('parking', 'surface') in ('surface', 'street_side', 'lane')
    ])
    husyta = unary_union([r['g'] for r in byggnader])
    vagyta = vagyta.union(parkering.difference(husyta)).intersection(framkomligt).simplify(0.06).buffer(0)

    plats = unary_union([r['g'] for r in [*mark, *infra] if r['class'] in ('plaza', 'platform', 'pier') and 'Polygon' in r['g'].geom_type]
                        + [r['g'].buffer(1.2) for r in infra if r['class'] in ('platform', 'pier') and r['g'].geom_type == 'LineString'])
    trottoar = unary_union(
        [v['g'].buffer(v['b'] / 2 + TROTTOAR) for v in vagar if v['k'] in MED_TROTTOAR]
        + [v['g'].buffer(v['b'] / 2) for v in gang] + [plats]
    ).buffer(1).buffer(-1)
    brygga = plats.intersection(vatten)
    trottoar = trottoar.intersection(framkomligt.union(brygga)).difference(vagyta).simplify(0.06).buffer(0)

    storhus = unary_union([r['g'] for r in byggnader if r['g'].area > 260])
    gronska = unary_union([
        r['g'] for r in [*mark, *land]
        if r['class'] in ('grass', 'park', 'garden', 'playground', 'forest', 'wood', 'scrub', 'village_green', 'meadow', 'cemetery', 'pitch')
        and 'Polygon' in r['g'].geom_type
    ])
    gard = storhus.buffer(13).buffer(-9).difference(gronska)
    gard = gard.intersection(torrt).difference(vagyta).difference(trottoar).simplify(0.1).buffer(0)
    gras = torrt.difference(unary_union([vagyta, trottoar, gard])).buffer(0)
    dack = brodack.union(brygga).intersection(vatten.buffer(0.01))

    # --- Kanter ----------------------------------------------------------
    inre = ram.buffer(-0.5)
    kantsten = vagyta.boundary.intersection(inre).difference(vatten.buffer(0.3))
    kaj = vatten.boundary.intersection(inre)
    brokant = dack.boundary.intersection(vatten.buffer(-0.15))
    racke = brodack.boundary.intersection(vatten.buffer(-0.15))

    # --- Vägmarkering ----------------------------------------------------
    antal = {}
    for v in vagar:
        if v['k'] == 'service':
            continue
        for n in v['noder'] or []:
            antal[n['connector_id']] = antal.get(n['connector_id'], 0) + (1 if n['at'] in (0.0, 1.0) else 2)
    streck, stopp = [], []
    korsningar = []
    for v in vagar:
        for n in v['noder'] or []:
            if antal.get(n['connector_id'], 0) >= 3:
                korsningar.append(v['hel'].interpolate(n['at'], normalized=True))
    korsyta = unary_union([p.buffer(9) for p in korsningar])
    overgang = [g for g in gang if g['sub'] == 'crosswalk']
    overyta = unary_union([g['g'].buffer(3) for g in overgang])
    for v in vagar:
        if v['k'] not in ('trunk', 'secondary', 'tertiary') or v['enkel']:
            continue
        for d in getattr(v['g'].difference(korsyta).difference(overyta), 'geoms', [v['g'].difference(korsyta).difference(overyta)]):
            if d.is_empty or d.geom_type != 'LineString':
                continue
            s = 1.5
            while s + 3 < d.length:
                streck.append(platta(substring(d, s, s + 3).simplify(0.05).coords))
                s += 9
    zebra = []
    for g in overgang:
        for d in getattr(g['g'].intersection(vagyta), 'geoms', [g['g'].intersection(vagyta)]):
            if d.is_empty or d.geom_type != 'LineString' or d.length < 2.5:
                continue
            a, b = d.coords[0], d.coords[-1]
            L = math.dist(a, b)
            if L < 2.5:
                continue
            ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            n = int((L - 0.5) // 1.0)
            start = (L - (n - 1) * 1.0) / 2
            for i in range(n):
                s = start + i
                cx, cy = a[0] + ux * s, a[1] + uy * s
                zebra.append([round(q * 100) for q in (cx, cy)] + [round(math.atan2(uy, ux), 3)])

    # --- Hus -------------------------------------------------------------
    husut = []
    for r in byggnader:
        c = r['g'].centroid
        centrum = -330 < c.x < 420 and -420 < c.y < 520 and r['g'].distance(Point(60, 130)) < 480 and c.x > -230
        typ, v, h = hus(r, centrum)
        for p in getattr(r['g'].simplify(0.15), 'geoms', [r['g'].simplify(0.15)]):
            if p.geom_type == 'Polygon' and p.area > 5:
                p = shapely.geometry.polygon.orient(p)
                husut.append(dict(p=ytor(p)[0], t=typ, v=v, h=h, s=round(slump(r), 3), k=int(p.intersects(karna)),
                                  **({'n': r['namn']} if r['namn'] else {})))

    # --- Träd ------------------------------------------------------------
    hinder = unary_union([vagyta.buffer(0.7), husyta.buffer(1.8), vatten.buffer(0.8)])
    shapely.prepare(hinder)
    trad = [(r['g'].x, r['g'].y) for r in land if r['class'] == 'tree' and ram.contains(r['g']) and not hinder.contains(r['g'])]
    skog = unary_union([r['g'] for r in land if r['class'] in ('forest', 'wood') and 'Polygon' in r['g'].geom_type]).intersection(ram)
    skog = skog.difference(hinder.union(trottoar.buffer(1)))
    shapely.prepare(skog)
    import random
    rnd = random.Random(461)
    steg = 7.5
    n = int((HALV + KULISS) * 2 / steg)
    for i in range(n):
        for j in range(n):
            x = -HALV - KULISS + (i + rnd.random()) * steg
            y = -HALV - KULISS + (j + rnd.random()) * steg
            if skog.contains(Point(x, y)):
                trad.append((x, y))

    # --- Lyktstolpar (utsmyckning, finns inte i OSM-datan) ------------------
    lyktor = []
    fritt = trottoar.buffer(-0.25).difference(husyta.buffer(0.8)).difference(overyta)
    shapely.prepare(fritt)
    for v in vagar:
        if v['k'] not in MED_TROTTOAR or v['g'].geom_type != 'LineString':
            continue
        s, sida = 14, 1
        while s < v['g'].length - 6:
            a, b = v['g'].interpolate(s), v['g'].interpolate(s + 0.5)
            dx, dy = (b.x - a.x) / 0.5, (b.y - a.y) / 0.5
            o = v['b'] / 2 + 0.7
            p = Point(a.x - dy * o * sida, a.y + dx * o * sida)
            if fritt.contains(p) and all((p.x - q[0]) ** 2 + (p.y - q[1]) ** 2 > 22 ** 2 for q in lyktor):
                lyktor.append((p.x, p.y, math.atan2(-dx * sida, dy * sida)))
            s += 32
            sida = -sida

    gator = [
        dict(k=v['k'], b=v['b'], **({'n': v['namn']} if v['namn'] else {}), p=platta(d.simplify(0.15).coords))
        for v in [*vagar, *[g for g in gang if g['k'] == 'pedestrian']]
        for d in getattr(v['g'], 'geoms', [v['g']]) if d.geom_type == 'LineString' and d.length > 1
    ]

    ut = dict(
        kalla='© OpenStreetMaps bidragsgivare (ODbL), via Overture Maps Foundation',
        mitt=[LON0, LAT0], halv=HALV, kuliss=KULISS,
        vatten=ytor(vatten), land=ytor(torrt), vag=ytor(vagyta), trottoar=ytor(trottoar), gard=ytor(gard), gras=ytor(gras),
        kantsten=linjer(kantsten), kaj=linjer(kaj), brokant=linjer(brokant), racke=linjer(racke, 1),
        streck=streck, zebra=zebra, hus=husut, gator=gator,
        trad=[platta([t]) for t in trad],
        lyktor=[[*platta([t[:2]]), round(t[2], 3)] for t in lyktor],
    )
    (ROT / 'public').mkdir(exist_ok=True)
    fil = ROT / 'public' / 'karta.json'
    fil.write_text(json.dumps(ut, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    print(fil, f'{fil.stat().st_size / 1e6:.2f} MB', {k: len(v) for k, v in ut.items() if isinstance(v, list)})


if __name__ == '__main__':
    if '--ny' in sys.argv and CACHE.exists():
        for f in CACHE.glob('*.parquet'):
            f.unlink()
    hamta()
    bygg()
