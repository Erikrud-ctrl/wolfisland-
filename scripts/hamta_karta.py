"""Hämtar OpenStreetMap-data för centrala Trollhättan och bygger public/karta.json.

Datan hämtas från Overture Maps öppna arkiv, som innehåller OpenStreetMap i
filformat som går att läsa områdesvis. Bara objekt vars källa är OpenStreetMap
används. Licens: ODbL, © OpenStreetMaps bidragsgivare.

Höjderna kommer från Copernicus DEM GLO-30.

Kör:  pip install pyarrow shapely scipy tifffile imagecodecs && python3 scripts/hamta_karta.py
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

import numpy as np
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
LON0, LAT0 = 12.28835, 58.28395  # kartans nollpunkt, vid Drottningtorget
X0, Y0, X1, Y1 = -1000, -1080, 500, 500  # spelområdet i meter från nollpunkten, y norrut
KULISS = 250  # extra meter utanför, bara som bakgrund
KX = 111320 * math.cos(math.radians(LAT0))
KY = 111412
BUCKET = 'overturemaps-us-west-2'
HOJDFIL = ('https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N58_00_E012_00_DEM/'
           'Copernicus_DSM_COG_10_N58_00_E012_00_DEM.tif')
RUTA = 12.5  # terrängens rutnät i meter
NOLL = 40.0  # höjd över havet som blir 0 i spelet
KANAL = 38.0  # vattenytan ovanför fallen
# Vattenytan genom fallen: (y norrut, meter över havet), uppmätt i höjddatan
FORS = [(70, 34.5), (-90, 33), (-165, 30), (-178, 27), (-205, 26), (-222, 20), (-300, 18.5), (-390, 16.5),
        (-425, 15.5), (-440, 12.5), (-478, 11.5), (-492, 9.2), (-800, 8.8), (-1000, 8), (-1500, 8)]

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
    if not (CACHE / 'hojd.tif').exists():
        urllib.request.urlretrieve(HOJDFIL, CACHE / 'hojd.tif')
    saknas = [t for t in TYPER if not (CACHE / f'{t}.parquet').exists()]
    if not saknas:
        return
    utgava = senaste_utgava()
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY'))
    d = KULISS + 100
    x0, x1, y0, y1 = LON0 + (X0 - d) / KX, LON0 + (X1 + d) / KX, LAT0 + (Y0 - d) / KY, LAT0 + (Y1 + d) / KY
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


def niva_fors(y):
    ys = [p[0] for p in FORS][::-1]
    return float(np.interp(y, ys, [p[1] for p in FORS][::-1]))


def terrang(ram, vatten_lugnt, fors, husyta, skog, vagar, broar):
    """Räknar fram markhöjden i ett rutnät.

    Höjddatan mäter även tak och trädkronor. Därför anpassas en mjuk yta som
    följer de låga värdena, är plan tvärs över vägar och går rakt över broar.
    """
    import tifffile
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import spsolve

    bx0, by0, bx1, by1 = ram.bounds
    nx, ny = round((bx1 - bx0) / RUTA) + 1, round((by1 - by0) / RUTA) + 1
    bild = tifffile.imread(CACHE / 'hojd.tif')
    H, W = bild.shape
    rader = []  # (index, koefficienter, värde, vikt, asymmetrisk)

    def vikter(x, y):
        fx = min(max((x - bx0) / RUTA, 0), nx - 1.001)
        fy = min(max((y - by0) / RUTA, 0), ny - 1.001)
        i, j = int(fx), int(fy)
        u, v = fx - i, fy - j
        return [(j * nx + i, (1 - u) * (1 - v)), (j * nx + i + 1, u * (1 - v)), ((j + 1) * nx + i, (1 - u) * v), ((j + 1) * nx + i + 1, u * v)]

    vatten = vatten_lugnt.union(fors)
    for g in (vatten, husyta, skog):
        shapely.prepare(g)
    for r in range(int((59 - LAT0 - by1 / KY) * H), int((59 - LAT0 - by0 / KY) * H) + 1):
        for c in range(int((LON0 + bx0 / KX - 12) * W), int((LON0 + bx1 / KX - 12) * W) + 1):
            x = ((c + 0.5) / W + 12 - LON0) * KX
            y = (59 - (r + 0.5) / H - LAT0) * KY
            cell = box(x - 12, y - 15, x + 12, y + 15)
            if cell.intersection(vatten).area > 90:
                continue
            tackt = cell.intersection(husyta).area / cell.area
            vikt = 1.0 if tackt < 0.05 else 0.35 if tackt < 0.25 else 0.08
            if skog.intersects(cell):
                vikt *= 0.4
            rader.append((vikter(x, y), float(bild[r, c]), vikt, True))
    # Mjukhet i båda riktningarna
    mjuk = 0.45
    for j in range(ny):
        for i in range(nx):
            k = j * nx + i
            if 0 < i < nx - 1:
                rader.append(([(k - 1, 1), (k, -2), (k + 1, 1)], 0, mjuk, False))
            if 0 < j < ny - 1:
                rader.append(([(k - nx, 1), (k, -2), (k + nx, 1)], 0, mjuk, False))
            rader.append(([(k, 1)], 45, 1e-5, False))

    def neg(v, f):
        return [(i, w * f) for i, w in v]

    for v in vagar:
        for d in getattr(v['g'], 'geoms', [v['g']]):
            s = 4.0
            while s < d.length - 4:
                a, p, b = d.interpolate(s - 4), d.interpolate(s), d.interpolate(s + 4)
                L = math.dist((a.x, a.y), (b.x, b.y)) or 1
                tx, ty = -(b.y - a.y) / L * 6, (b.x - a.x) / L * 6
                rader.append((vikter(p.x + tx, p.y + ty) + neg(vikter(p.x - tx, p.y - ty), -1), 0, 1.6, False))
                if s > 10 and s < d.length - 10:
                    e, f = d.interpolate(s - 10), d.interpolate(s + 10)
                    rader.append((vikter(e.x, e.y) + neg(vikter(p.x, p.y), -2) + vikter(f.x, f.y), 0, 1.6, False))
                s += 8
    for d in broar:
        n = max(3, int(d.length / 5))
        a, b = d.coords[0], d.coords[-1]
        for i in range(1, n):
            t = i / n
            p = d.interpolate(t, normalized=True)
            for o in (-6, 0, 6):
                L = math.dist(a, b) or 1
                q = (p.x - (b[1] - a[1]) / L * o, p.y + (b[0] - a[0]) / L * o)
                rader.append((vikter(*q) + neg(vikter(*a), -(1 - t)) + neg(vikter(*b), -t), 0, 12, False))
    # Stränderna ska ligga ovanför vattnet
    strand = []
    vidbro = unary_union([d.buffer(32) for d in broar])
    shapely.prepare(vidbro)
    for del_, lugn in ((vatten_lugnt, True), (fors, False)):
        for g in getattr(del_.boundary, 'geoms', [del_.boundary]):
            s = 0
            while s < g.length:
                p = g.interpolate(s)
                if ram.contains(p):
                    strand.append((vikter(p.x, p.y), (KANAL if lugn else niva_fors(p.y)) + 1.5, 0 if vidbro.contains(p) else 1.2 if lugn else 0))
                s += 6

    z = np.full(nx * ny, 45.0)
    for varv in range(14):
        R, C, V, B = [], [], [], []
        n = 0
        for vik, varde, w, asym in rader:
            if asym and varv:
                rest = varde - sum(z[i] * q for i, q in vik)
                # Träd och tak höjer värdet, men inget är högre än tolv meter i snitt över en ruta
                w = w * (1 if rest < 0.5 else 0.35 if rest < 2 else 0.08 if rest < 11 else 0.8)
            for i, q in vik:
                R.append(n), C.append(i), V.append(q * w)
            B.append(varde * w)
            n += 1
        for vik, minst, mjukvikt in strand:
            nu = sum(z[i] * q for i, q in vik)
            if varv and mjukvikt and nu > minst + 1.5:
                # Höga stränder dras ned, annars blir kajen en hög mur
                for i, q in vik:
                    R.append(n), C.append(i), V.append(q * mjukvikt)
                B.append((minst + 1) * mjukvikt)
                n += 1
            if varv and nu < minst + 0.05:
                for i, q in vik:
                    R.append(n), C.append(i), V.append(q * 3)
                B.append(minst * 3)
                n += 1
        A = coo_matrix((V, (R, C)), shape=(n, nx * ny)).tocsr()
        ny_z = spsolve((A.T @ A).tocsc(), A.T @ np.array(B))
        andring = np.abs(ny_z - z).max()
        z = ny_z
        if andring < 0.05:
            break
    return nx, ny, z.reshape(ny, nx), vikter


def bygg():
    ram = box(X0 - KULISS, Y0 - KULISS, X1 + KULISS, Y1 + KULISS)
    karna = box(X0, Y0, X1, Y1)
    seg = [r for r in las('segment') if r['g'].intersects(ram)]
    mark = las('land_use')
    land = las('land')
    infra = las('infrastructure')
    byggnader = [r for r in las('building') if r['g'].intersects(ram) and r['g'].area > 6 and not r['is_underground']]

    vattendrag = [r for r in las('water') if 'Polygon' in r['g'].geom_type and r['class'] != 'swimming_pool' and r['g'].intersects(ram)]
    holmar = unary_union([r['g'] for r in land if r['class'] == 'islet' and 'Polygon' in r['g'].geom_type])

    def ar_fors(r):
        # Älvfåran nedanför dammarna: de två älvytor som inte hör till kanalen
        p = r['g'].intersection(ram).representative_point()
        return r['class'] == 'river' and p.x < -480 and p.y < 60 and r['g'].area > 5000

    dammar = [r['g'].intersection(ram).simplify(0.25).buffer(0) for r in vattendrag if r['class'] not in ('river', 'canal')]
    fors = unary_union([r['g'] for r in vattendrag if ar_fors(r)]).difference(holmar).intersection(ram).simplify(0.25).buffer(0)
    lugnt = unary_union([r['g'] for r in vattendrag if r['class'] in ('river', 'canal') and not ar_fors(r)])
    lugnt = lugnt.difference(holmar).difference(fors).intersection(ram).simplify(0.25).buffer(0)
    vatten = unary_union([fors, lugnt, *dammar])

    # --- Vägar -----------------------------------------------------------
    vagar, gang, over, broar = [], [], [], []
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
            for d in getattr(g.intersection(vatten.buffer(22)), 'geoms', [g.intersection(vatten.buffer(22))]):
                if d.geom_type == 'LineString' and d.intersection(vatten).length > 2:
                    broar.append(d)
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
    torgyta = unary_union([r['g'] for r in mark if r['class'] == 'plaza' and 'Polygon' in r['g'].geom_type]
                          )
    trottoar = trottoar.intersection(framkomligt.union(brygga)).difference(vagyta).simplify(0.06).buffer(0)

    torg = trottoar.intersection(torgyta).buffer(0)
    trottoar = trottoar.difference(torg).buffer(0)

    storhus = unary_union([r['g'] for r in byggnader if r['g'].area > 260])
    gronska = unary_union([
        r['g'] for r in [*mark, *land]
        if r['class'] in ('grass', 'park', 'garden', 'playground', 'forest', 'wood', 'scrub', 'village_green', 'meadow', 'cemetery', 'pitch')
        and 'Polygon' in r['g'].geom_type
    ])
    gard = storhus.buffer(13).buffer(-9).difference(gronska)
    gard = gard.intersection(torrt).difference(vagyta).difference(trottoar).difference(torg).simplify(0.1).buffer(0)
    gras = torrt.difference(unary_union([vagyta, trottoar, torg, gard])).buffer(0)
    dack = brodack.union(brygga).intersection(vatten.buffer(0.01))

    # --- Kanter ----------------------------------------------------------
    inre = ram.buffer(-0.5)
    kantsten = vagyta.boundary.intersection(inre).difference(vatten.buffer(0.3))
    kaj = unary_union([lugnt.boundary, *[d.boundary for d in dammar]]).intersection(inre)
    klippa = fors.boundary.intersection(inre)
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
        centrum = r['g'].distance(Point(60, 130)) < 480 and c.x > -230 and c.y > -420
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
    steg = 8.5
    for i in range(int((X1 - X0 + 2 * KULISS) / steg)):
        for j in range(int((Y1 - Y0 + 2 * KULISS) / steg)):
            x = X0 - KULISS + (i + rnd.random()) * steg
            y = Y0 - KULISS + (j + rnd.random()) * steg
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

    # --- Terräng -----------------------------------------------------------
    nx, ny, z, vikter = terrang(ram, unary_union([lugnt, *dammar]), fors, husyta, skog, vagar, broar)

    def hojd(x, y):
        return sum(z.flat[i] * w for i, w in vikter(x, y))

    vattenut = [dict(p=p, y=round((KANAL - NOLL) * 100)) for p in ytor(lugnt)]
    vattenut += [dict(p=p) for p in ytor(fors)]
    for d in dammar:
        lagst = min(hojd(*q) for g in getattr(d, 'geoms', [d]) for q in g.exterior.coords)
        vattenut += [dict(p=p, y=round((lagst - 0.5 - NOLL) * 100)) for p in ytor(d)]

    # --- Föremål som finns utritade i OSM --------------------------------------
    saker = []
    vid = {'bench': 'bank', 'fountain': 'fontan', 'artwork': 'konst', 'traffic_signals': 'signal', 'bus_stop': 'busstopp'}
    vagtrad = STRtree([v['g'] for v in vagar])
    for r in infra:
        if r['class'] not in vid or not karna.contains(r['g']):
            continue
        p = r['g'].centroid
        i = int(vagtrad.nearest(p))
        v = vagar[i]
        s0 = v['g'].project(p)
        a, b = v['g'].interpolate(max(0, s0 - 1)), v['g'].interpolate(s0 + 1)
        L = math.dist((a.x, a.y), (b.x, b.y)) or 1
        dx, dy = (b.x - a.x) / L, (b.y - a.y) / L
        if r['class'] == 'traffic_signals':
            # Punkten ligger i körbanan; stolpen ställs på höger sida
            p = Point(p.x + dy * (v['b'] / 2 + 0.6), p.y - dx * (v['b'] / 2 + 0.6))
        elif vagyta.buffer(0.3).contains(p):
            continue
        if husyta.contains(p) or vatten.contains(p):
            continue
        saker.append([vid[r['class']], round(p.x * 100), round(p.y * 100), round(math.atan2(dy, dx), 3)])

    gator = [
        dict(k=v['k'], b=v['b'], **({'n': v['namn']} if v['namn'] else {}), p=platta(d.simplify(0.15).coords))
        for v in [*vagar, *[g for g in gang if g['k'] == 'pedestrian']]
        for d in getattr(v['g'], 'geoms', [v['g']]) if d.geom_type == 'LineString' and d.length > 1
    ]

    ut = dict(
        kalla='© OpenStreetMaps bidragsgivare (ODbL), via Overture Maps Foundation. Höjder: Copernicus DEM GLO-30',
        mitt=[LON0, LAT0], ram=[X0, Y0, X1, Y1], kuliss=KULISS,
        terrang=dict(x0=X0 - KULISS, y0=Y0 - KULISS, nx=nx, ny=ny, ruta=RUTA, z=[round((v - NOLL) * 100) for v in z.flat]),
        fors=[[y, round((h - NOLL) * 100)] for y, h in FORS],
        vatten=vattenut, torg=ytor(torg), saker=saker, klippa=linjer(klippa), land=ytor(torrt), vag=ytor(vagyta), trottoar=ytor(trottoar), gard=ytor(gard), gras=ytor(gras),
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
