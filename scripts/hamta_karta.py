"""Hämtar OpenStreetMap-data för Trollhättan, vägen till Vargön och Vargön, och bygger public/karta/.

Världen delas i rutor på 500 meter. Spelet laddar rutorna runt bilen och släpper
dem bakom den. index.json beskriver rutnätet och fjarr.json landskapet på håll.

Datan hämtas från Overture Maps öppna arkiv, som innehåller OpenStreetMap i
filformat som går att läsa områdesvis. Bara objekt vars källa är OpenStreetMap
används. Licens: ODbL, © OpenStreetMaps bidragsgivare.

Höjderna kommer från Copernicus DEM GLO-30, och skog och åker på håll från ESA WorldCover.

Kör:  pip install pyarrow shapely scipy tifffile imagecodecs && python3 scripts/hamta_karta.py
Hämtade råfiler cachas i mappen .kartcache.
"""
import base64
import heapq
import json
import math
import os
import random
import re
import sys
import time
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
X0, Y0, X1, Y1 = -1000, -1080, 500, 500  # innerstaden i meter från nollpunkten, y norrut
GAMMAL = box(X0 - 250, Y0 - 250, X1 + 250, Y1 + 250)
STAD = box(X0, Y0, X1, Y1)
SIDA = 500  # rutornas sida i meter
VARGON = (6973, 7937)  # målet för vägen
OMRADE = (12.25, 58.24, 12.47, 58.40)  # hämtat område: väst, syd, öst, nord
KX = 111320 * math.cos(math.radians(LAT0))
KY = 111412
BUCKET = 'overturemaps-us-west-2'
HOJDFIL = ('https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N58_00_E012_00_DEM/'
           'Copernicus_DSM_COG_10_N58_00_E012_00_DEM.tif')
RUTA = 12.5  # terrängens rutnät i meter
NOLL = 40.0  # höjd över havet som blir 0 i spelet
KANAL = 38.0  # vattenytan ovanför fallen
VANERN = 42.5  # Vänern och älven ovanför dammen i Vargön
# Vattenytan genom fallen: (y norrut, meter över havet), uppmätt i höjddatan
FORS = [(70, 34.5), (-90, 33), (-165, 30), (-178, 27), (-205, 26), (-222, 20), (-300, 18.5), (-390, 16.5),
        (-425, 15.5), (-440, 12.5), (-478, 11.5), (-492, 9.2), (-800, 8.8), (-1000, 8), (-1500, 8)]

TYPER = {
    'water': 'base', 'land': 'base', 'land_use': 'base', 'infrastructure': 'base',
    'segment': 'transportation', 'building': 'buildings', 'land_cover': 'base',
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
    x0, y0, x1, y1 = OMRADE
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
        if t != 'land_cover' and r['sources'][0]['dataset'] != 'OpenStreetMap':
            continue
        g = shapely.transform(wkb.loads(r['geometry']), lambda a: (a - [LON0, LAT0]) * [KX, KY])
        r['g'] = g if g.is_valid else g.buffer(0)
        r['namn'] = (r.get('names') or {}).get('primary')
        r['taggar'] = dict(r.get('source_tags') or [])
        ut.append(r)
    return ut


# Körbanans bredd i meter: (dubbelriktad, enkelriktad)
BREDD = {
    'trunk': (9, 7), 'primary': (8.5, 7), 'secondary': (8, 6.5), 'tertiary': (7.5, 5.5), 'unclassified': (6.5, 4.5),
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


def hus(r, centrum, tatort, industri):
    """Bestämmer husets typ, antal våningar och höjd. OSM saknar oftast höjd, så den uppskattas."""
    k, u, area, s = r['class'], r['subtype'], r['g'].area, slump(r)
    stad = r['g'].intersects(GAMMAL)
    if k in ('roof', 'shelter', 'carport'):
        return 'tak', 1, 3.0
    if industri:
        # Smältverket: ugnshallarna är höga, resten är lägre verkstäder
        return 'verk', 2, r['height'] or (24 if area > 3000 else 17 if area > 1000 else 9 if area > 250 else 5)
    if k in ('garage', 'garages', 'shed') or (k is None and area < (45 if stad else 62)):
        typ, v = 'garage', 1
    elif k in ('church', 'chapel') or u == 'religious':
        typ, v = 'kyrka', 3
    elif k in ('house', 'detached', 'terrace') or (k is None and u is None and area < (190 if stad else 270) and not centrum):
        typ, v = 'villa', 2 if stad or s < 0.55 else 1
    elif not tatort and (k in ('barn', 'farm', 'farm_auxiliary', 'stable', 'sty', 'cowshed') or u in (None, 'agricultural')):
        typ, v = 'lada', 2
    elif u == 'industrial' or k in ('warehouse', 'supermarket', 'sports_hall', 'hangar'):
        typ, v = 'hall', 2
    elif u in ('education', 'medical', 'civic', 'entertainment', 'transportation'):
        typ, v = 'offentlig', 3 if stad else 2
    elif k in ('hotel',):
        typ, v = 'kontor', 5 if stad else 3
    elif u == 'commercial' or (k is None and area > 2600):
        typ, v = 'kontor' if stad else 'hall', 3 if stad else 2
    elif centrum:
        typ, v = 'stenhus', 3 if s < 0.45 else 4
    elif stad:
        typ, v = 'flerbostad', 3 if s < 0.6 else 4
    else:
        typ, v = 'flerbostad', 2 if s < 0.55 else 3
    v = r['num_floors'] or v
    vh = {'garage': 2.6, 'villa': 2.8, 'hall': 3.8, 'kyrka': 3.6, 'offentlig': 3.4, 'kontor': 3.5, 'lada': 2.7}.get(typ, 3.1)
    return typ, v, r['height'] or round(v * vh + (0.9 if typ in ('stenhus', 'kontor') else 0.3), 2)


def niva_fors(y):
    ys = [p[0] for p in FORS][::-1]
    return float(np.interp(y, ys, [p[1] for p in FORS][::-1]))


class Hojder:
    """Höjddatan med uppslagning i kartans meter."""

    def __init__(self):
        import tifffile
        self.bild = tifffile.imread(CACHE / 'hojd.tif')
        self.H, self.W = self.bild.shape

    def index(self, x, y):
        return ((59 - np.asarray(y) / KY - LAT0) * self.H).astype(int), ((LON0 + np.asarray(x) / KX - 12) * self.W).astype(int)

    def __call__(self, x, y):
        return self.bild[self.index(x, y)]


def delad_ordning(j, i):
    """Ordnar rutnätets punkter så att området delas i halvor, med skiljelinjerna sist. Det gör ekvationerna snabba att lösa."""
    ut = []

    def dela(n):
        if len(n) < 60:
            ut.append(n)
            return
        axel = j[n] if np.ptp(j[n]) > np.ptp(i[n]) else i[n]
        m = int(np.median(axel))
        # Tre punkter bred skiljelinje: sambanden räcker högst så långt
        skilje = np.abs(axel - m) <= 1
        if skilje.all():
            ut.append(n)
            return
        dela(n[axel < m - 1])
        dela(n[axel > m + 1])
        ut.append(n[skilje])

    dela(np.arange(len(j)))
    return np.concatenate(ut)


def terrang(rutor, dem, vatten, vatten_nivaer, fors, husyta, skog, vagar, broar, planer):
    """Räknar fram markhöjden i ett rutnät.

    Höjddatan mäter även tak och trädkronor. Därför anpassas en mjuk yta som
    följer de låga värdena, är plan tvärs över vägar och går rakt över broar.
    Bara de rutor som ska byggas räknas ut.
    """
    from scipy.sparse import csr_matrix, diags, vstack
    from scipy.sparse.linalg import splu

    ram = unary_union([ruta_box(*r) for r in rutor])
    n1 = round(SIDA / RUTA)
    bx0, by0, bx1, by1 = ram.bounds
    nx, ny = round((bx1 - bx0) / RUTA) + 1, round((by1 - by0) / RUTA) + 1
    aktiv = np.zeros((ny, nx), bool)
    for i, j in rutor:
        a, b = round((X0 + i * SIDA - bx0) / RUTA), round((Y0 + j * SIDA - by0) / RUTA)
        aktiv[b:b + n1 + 1, a:a + n1 + 1] = True
    nr = np.full((ny, nx), -1)
    nr[aktiv] = np.arange(aktiv.sum())
    antal = int(aktiv.sum())

    def vikter(x, y):
        """Rutnätets fyra hörn runt varje punkt och deras andelar."""
        x, y = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float))
        fx, fy = np.clip((x - bx0) / RUTA, 0, nx - 1.001), np.clip((y - by0) / RUTA, 0, ny - 1.001)
        i, j = fx.astype(int), fy.astype(int)
        u, v = fx - i, fy - j
        # Punkter utanför rutorna pekar på hörn som inte finns och sorteras bort
        return (np.stack([nr[j, i], nr[j, i + 1], nr[j + 1, i], nr[j + 1, i + 1]], 1),
                np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], 1))

    grupper = []  # (index, koefficienter, värden, vikter, asymmetrisk)

    def lagg(delar, varde, vikt, asym=False):
        I = np.concatenate([d[0] for d in delar], 1)
        W = np.concatenate([d[1] for d in delar], 1)
        ok = (I >= 0).all(1)
        n = len(I)
        grupper.append((I[ok], W[ok], np.broadcast_to(np.asarray(varde, float), n)[ok], np.broadcast_to(np.asarray(vikt, float), n)[ok], asym))

    def ganger(d, f):
        return d[0], d[1] * np.reshape(f, (-1, 1))

    # Höjddatans mätpunkter
    r0, c0 = dem.index(bx0, by1)
    r1, c1 = dem.index(bx1, by0)
    R, C = [q.ravel() for q in np.mgrid[r0:r1 + 1, c0:c1 + 1]]
    x = ((C + 0.5) / dem.W + 12 - LON0) * KX
    y = (59 - (R + 0.5) / dem.H - LAT0) * KY
    inne = shapely.contains_xy(ram, x, y)
    x, y, varde = x[inne], y[inne], dem.bild[R[inne], C[inne]].astype(float)
    celler = shapely.box(x - 12, y - 15, x + 12, y + 15)

    def andel(yta):
        delar = STRtree([p for p in getattr(yta, 'geoms', [yta]) if not p.is_empty])
        a, b = delar.query(celler, predicate='intersects')
        ut = np.zeros(len(celler))
        np.add.at(ut, a, shapely.area(shapely.intersection(celler[a], delar.geometries[b])))
        return ut / 720

    torr = andel(vatten) * 720 <= 90
    tackt, tradtackt = andel(husyta), andel(skog)
    vikt = np.where(tackt < 0.05, 1.0, np.where(tackt < 0.25, 0.35, 0.08)) * np.where(tradtackt > 0, 0.4, 1)
    # På landet mäter höjddatan trädkronorna; dra av en uppskattad del av trädens höjd
    landet = ~shapely.contains_xy(GAMMAL, x, y)
    varde = varde - np.where(landet, 8.5 * np.clip(tradtackt * 1.3 - 0.2, 0, 1), 0)
    lagg([vikter(x[torr], y[torr])], varde[torr], vikt[torr], True)

    # Mjukhet i båda riktningarna
    for a, b, c in ((nr[:, :-2], nr[:, 1:-1], nr[:, 2:]), (nr[:-2], nr[1:-1], nr[2:])):
        I = np.stack([a.ravel(), b.ravel(), c.ravel()], 1)
        lagg([(I, np.tile([1.0, -2.0, 1.0], (len(I), 1)))], 0, 0.45)
    alla = np.arange(antal)[:, None]
    lagg([(alla, np.ones((antal, 1)))], 45, 1e-5)

    for v in vagar:
        for d in getattr(v['g'], 'geoms', [v['g']]):
            s = np.arange(4.0, d.length - 4, 8)
            if not len(s):
                continue
            a, p, b = [shapely.get_coordinates(shapely.line_interpolate_point(d, s + o)) for o in (-4, 0, 4)]
            t = b - a
            t = t / np.maximum(np.hypot(*t.T), 1e-6)[:, None] * 6
            lagg([vikter(p[:, 0] - t[:, 1], p[:, 1] + t[:, 0]), ganger(vikter(p[:, 0] + t[:, 1], p[:, 1] - t[:, 0]), -np.ones(len(s)))], 0, 1.6)
            s = s[(s > 10) & (s < d.length - 10)]
            if len(s):
                e, p, f = [shapely.get_coordinates(shapely.line_interpolate_point(d, s + o)) for o in (-10, 0, 10)]
                lagg([vikter(*e.T), ganger(vikter(*p.T), np.full(len(s), -2.0)), vikter(*f.T)], 0, 1.6)
    # Fotbollsplaner är plana, med lite marginal runt om för läktare och strålkastare
    gx, gy = np.meshgrid(bx0 + np.arange(nx) * RUTA, by0 + np.arange(ny) * RUTA)
    for g in planer:
        inne = shapely.contains_xy(g.buffer(17), gx, gy) & (nr >= 0)
        for a, b in ((nr[:, :-1][inne[:, :-1] & inne[:, 1:]], nr[:, 1:][inne[:, :-1] & inne[:, 1:]]), (nr[:-1][inne[:-1] & inne[1:]], nr[1:][inne[:-1] & inne[1:]])):
            if len(a):
                lagg([(np.stack([a, b], 1), np.tile([1.0, -1.0], (len(a), 1)))], 0, 40)
    for d in broar:
        n = max(3, int(d.length / 5))
        a, b = d.coords[0], d.coords[-1]
        L = math.dist(a, b) or 1
        t = np.arange(1, n) / n
        p = shapely.get_coordinates(shapely.line_interpolate_point(d, t, normalized=True))
        for o in (-6, 0, 6):
            ett = np.ones(len(t))
            lagg([vikter(p[:, 0] - (b[1] - a[1]) / L * o, p[:, 1] + (b[0] - a[0]) / L * o),
                  ganger(vikter(ett * a[0], ett * a[1]), -(1 - t)), ganger(vikter(ett * b[0], ett * b[1]), -t)], 0, 12)

    # Stränderna ska ligga ovanför vattnet
    vidbro = unary_union([d.buffer(32) for d in broar])
    sx, sy, minst, mjuk = [], [], [], []
    for yta, niva in [*vatten_nivaer, (fors, None)]:
        for g in getattr(yta.boundary, 'geoms', [yta.boundary]):
            if g.is_empty:
                continue
            p = shapely.get_coordinates(shapely.line_interpolate_point(g, np.arange(0, g.length, 6)))
            ok = shapely.contains_xy(ram, *p.T)
            sx.append(p[ok, 0]), sy.append(p[ok, 1])
            minst.append(np.array([(niva_fors(q) if niva is None else niva) + 1.5 for q in p[ok, 1]]))
            mjuk.append(np.where(shapely.contains_xy(vidbro, *p[ok].T), 0, 0 if niva is None else 1.2))
    sx, sy, minst, mjuk = [np.concatenate(q) for q in (sx, sy, minst, mjuk)]
    SI, SW = vikter(sx, sy)
    ok = (SI >= 0).all(1)
    SI, SW, minst, mjuk = SI[ok], SW[ok], minst[ok], mjuk[ok]

    def matris(I, W):
        n, k = I.shape
        return csr_matrix((W.ravel(), I.ravel(), np.arange(0, n * k + 1, k)), shape=(n, antal))

    # Alla krav av samma slag läggs ihop till en matris; tusentals små var för sig tar minuter
    M = []
    for slag in (False, True):
        urval = [g for g in grupper if g[4] == slag]
        M.append((vstack([matris(I, W) for I, W, *_ in urval]).tocsr(), np.concatenate([g[2] for g in urval]), np.concatenate([g[3] for g in urval]), slag))
    S = matris(SI, SW)
    z = np.full(antal, 45.0)
    fast_, hoger = None, None
    ordning = delad_ordning(*np.nonzero(aktiv))

    def los(N, h):
        N = N.tocsr()[ordning][:, ordning].tocsc()
        h = h[ordning]
        lu = splu(N, permc_spec='NATURAL', options=dict(SymmetricMode=True), diag_pivot_thresh=0.0)
        ut = np.empty(antal)
        ut[ordning] = lu.solve(h)
        return ut

    forra = {}

    def lugna(namn, w):
        """Vikterna ändras gradvis mellan varven, annars slår branterna om fram och tillbaka."""
        steg = 0.35 / (1 + 0.7 * max(0, varv - 3))
        forra[namn] = forra.get(namn, w) * (1 - steg) + w * steg
        return forra[namn]

    for varv in range(12):
        if fast_ is None:
            fast_, hoger = csr_matrix((antal, antal)), np.zeros(antal)
            for A, v, w, asym in M:
                if not asym:
                    D = diags(w * w)
                    fast_, hoger = fast_ + A.T @ D @ A, hoger + A.T @ (w * w * v)
        N, h = fast_, hoger.copy()
        for A, v, w, asym in M:
            if asym:
                if varv:
                    rest = v - A @ z
                    # Träd och tak höjer värdet, men inget är högre än tolv meter i snitt över en ruta
                    w = w * lugna('hojd', np.where(rest < 0.5, 1, np.where(rest < 2, 0.35, np.where(rest < 11, 0.08, 0.8))))
                N, h = N + A.T @ diags(w * w) @ A, h + A.T @ (w * w * v)
        if varv:
            nu = S @ z
            # Höga stränder dras ned, annars blir kajen en hög mur
            w = lugna('hog', np.where(nu > minst + 1.5, mjuk, 0) ** 2)
            N, h = N + S.T @ diags(w) @ S, h + S.T @ (w * (minst + 1))
            w = np.where(nu < minst + 0.05, 9.0, 0)
            N, h = N + S.T @ diags(w) @ S, h + S.T @ (w * minst)
        ny_z = los(N, h)
        andring = np.quantile(np.abs(ny_z - z), 0.999)
        z = ny_z
        print('höjder, varv', varv, 'ändring', round(float(andring), 2), flush=True)
        if andring < 0.15:
            break
    ut = np.full((ny, nx), np.nan)
    ut[aktiv] = z
    return bx0, by0, ut


def ruta_box(i, j):
    return box(X0 + i * SIDA, Y0 + j * SIDA, X0 + (i + 1) * SIDA, Y0 + (j + 1) * SIDA)


# Hastigheter för vägvalet, km/h
FART = {'trunk': 90, 'primary': 80, 'secondary': 60, 'tertiary': 60, 'unclassified': 45, 'residential': 30}


def rutt(seg, start, mal):
    """Snabbaste vägen mellan två punkter, som en linje."""
    G, plats = {}, {}
    for n, r in enumerate(seg):
        if r['subtype'] != 'road' or r['class'] not in FART:
            continue
        noder = sorted(r['connectors'], key=lambda c: c['at'])
        for a, b in zip(noder, noder[1:]):
            tid = (b['at'] - a['at']) * r['g'].length / FART[r['class']]
            for p, q in ((a, b), (b, a)):
                plats[p['connector_id']] = r['g'].interpolate(p['at'], normalized=True)
                if q is b or not enkelriktad(r):
                    G.setdefault(p['connector_id'], []).append((q['connector_id'], tid, n, p['at'], q['at']))

    def nod(xy):
        return min(plats, key=lambda k: plats[k].distance(Point(xy)))

    a, b = nod(start), nod(mal)
    tid, fran, ko = {a: 0}, {}, [(0, a)]
    while ko:
        d, x = heapq.heappop(ko)
        if x == b:
            break
        for y, w, *via in G.get(x, []):
            if d + w < tid.get(y, 1e9):
                tid[y], fran[y] = d + w, (x, *via)
                heapq.heappush(ko, (d + w, y))
    delar = []
    while b != a:
        x, n, s, t = fran[b]
        c = list(substring(seg[n]['g'], min(s, t), max(s, t), normalized=True).coords)
        delar.append(c if s < t else c[::-1])
        b = x
    return LineString([p for d in delar[::-1] for p in d])


def byt_i_bitar(g):
    return [p for p in getattr(g, 'geoms', [g]) if not p.is_empty]


class Klippare:
    """Delar upp ytor och linjer på rutorna."""

    def __init__(self, rutor):
        self.rutor = rutor
        self.box = {r: ruta_box(*r) for r in rutor}

    def __call__(self, g, sort):
        ut = {r: [] for r in self.rutor}
        delar = [p for p in byt_i_bitar(g) if p.geom_type == sort]
        if sort == 'LineString' and delar:
            delar = byt_i_bitar(shapely.line_merge(shapely.MultiLineString(delar)))
        if not delar:
            return ut
        trad = STRtree(delar)
        for r in self.rutor:
            nara = [delar[i] for i in trad.query(self.box[r], predicate='intersects')]
            if nara:
                bit = shapely.intersection(np.array(nara, dtype=object), self.box[r])
                ut[r] = [y for b in bit for y in ytor(b)] if sort == 'Polygon' else [q for b in bit for q in linjer(b)]
        return ut


def fjarran(dem, tacke):
    """Landskapet på håll: höjd och marktyp var hundrade meter."""
    x0, y0, steg, nx, ny = -5000, -6000, 100, 181, 221
    X, Y = np.meshgrid(x0 + np.arange(nx) * steg, y0 + np.arange(ny) * steg)
    # Medelvärdet av fyra punkter tar bort enstaka tak och träd
    z = np.mean([dem(X + a, Y + b) for a in (-25, 25) for b in (-25, 25)], 0)
    sort = np.zeros(X.shape, np.uint8)
    for nr, k in enumerate(('grass', 'crop', 'shrub', 'barren', 'wetland', 'urban', 'forest')):
        for r in tacke:
            if r['subtype'] == k:
                sort[shapely.contains_xy(r['g'], X, Y)] = {'grass': 0, 'crop': 1, 'shrub': 0, 'barren': 0, 'wetland': 0, 'urban': 2, 'forest': 3}[k]
    for r in las('water'):
        if 'Polygon' in r['g'].geom_type and r['g'].area > 20000:
            sort[shapely.contains_xy(r['g'], X, Y)] = 4
    return dict(x0=x0, y0=y0, steg=steg, nx=nx, ny=ny,
                z=base64.b64encode(np.round((z - NOLL) * 10).astype('<i2').tobytes()).decode(),
                sort=base64.b64encode(sort.tobytes()).decode())


def bygg():
    start = time.time()
    dem = Hojder()
    seg_alla = las('segment')
    dit = rutt(seg_alla, (0, 0), VARGON)
    print('vägen till Vargön', round(dit.length), 'm')

    # --- Rutor -------------------------------------------------------------
    # Körbara: innerstaden, ett bälte längs vägen och hela Vargön
    kor = {(i, j) for i in range(3) for j in range(4)}
    kor |= {(i, j) for i in range(20) for j in range(-2, 26) if ruta_box(i, j).intersects(dit.buffer(170))}
    kor |= {(i, j) for i in range(12, 17) for j in range(17, 23)} | {(16, 16), (15, 16)}
    # Runt om ligger rutor som byggs som bakgrund men inte går att köra i
    rutor = sorted({(i + a, j + b) for i, j in kor for a in (-1, 0, 1) for b in (-1, 0, 1)})
    ram = unary_union([ruta_box(*r) for r in rutor])
    karna = unary_union([ruta_box(*r) for r in kor])
    landet = ram.difference(GAMMAL)
    shapely.prepare(ram), shapely.prepare(karna)
    print(len(kor), 'körbara rutor,', len(rutor), 'totalt')

    seg = [r for r in seg_alla if r['g'].intersects(ram)]
    mark = [r for r in las('land_use') if r['g'].intersects(ram)]
    land = [r for r in las('land') if r['g'].intersects(ram)]
    infra = [r for r in las('infrastructure') if r['g'].intersects(ram)]
    byggnader = [r for r in las('building') if r['g'].intersects(ram) and r['g'].area > 6 and not r['is_underground']]
    tacke = [r for r in las('land_cover') if r['cartography']['min_zoom'] == 8]

    def yta(lista, *klasser):
        return unary_union([r['g'] for r in lista if r['class'] in klasser and 'Polygon' in r['g'].geom_type]).intersection(ram).buffer(0)

    vattendrag = [r for r in las('water') if 'Polygon' in r['g'].geom_type and r['class'] != 'swimming_pool' and r['g'].intersects(ram)]
    holmar = unary_union([r['g'] for r in land if r['class'] == 'islet' and 'Polygon' in r['g'].geom_type])

    def ar_fors(r):
        # Älvfåran nedanför dammarna: de två älvytor som inte hör till kanalen
        bit = r['g'].intersection(GAMMAL)
        if bit.is_empty:
            return False
        p = bit.representative_point()
        return r['class'] == 'river' and p.x < -480 and p.y < 60 and r['g'].area > 5000

    fors = unary_union([r['g'] for r in vattendrag if ar_fors(r)]).difference(holmar).intersection(ram).simplify(0.25).buffer(0)
    # Älven och Vänern har två nivåer, skilda av dammen i Vargön. Dammar och småsjöar följer marken.
    storvatten = [r for r in vattendrag if not ar_fors(r) and (r['class'] in ('river', 'canal', 'bay') or r['g'].area > 60000)]
    storyta = unary_union([r['g'] for r in storvatten]).difference(holmar).difference(fors).intersection(ram)
    hoga, laga = [], []
    for r in rutor:
        for p in byt_i_bitar(storyta.intersection(ruta_box(*r))):
            if p.geom_type != 'Polygon' or p.area < 1:
                continue
            c = p.representative_point()
            (hoga if c.y > 7500 and np.median(dem(*shapely.get_coordinates(p).T)) > 41.2 or c.y > 8420 else laga).append(p)
    laga, hoga = [unary_union(q).simplify(0.25).buffer(0) for q in (laga, hoga)]
    hoga = hoga.difference(laga).buffer(0)
    tagna = {id(r) for r in storvatten}
    dammar = [r['g'].intersection(ram).simplify(0.25).buffer(0) for r in vattendrag if not ar_fors(r) and id(r) not in tagna]
    lugnt = unary_union([laga, hoga])
    vatten = unary_union([fors, lugnt, *dammar])

    husyta = unary_union([r['g'] for r in byggnader])
    # Tätort: där husen står tätt. Bara där finns trottoarer och gatlyktor.
    tatort = unary_union([GAMMAL, *[p for p in byt_i_bitar(husyta.buffer(45).buffer(-22)) if p.area > 60000]])
    shapely.prepare(tatort)

    # --- Vägar -----------------------------------------------------------
    vagar, gang, over, broar, spar = [], [], [], [], []
    vatten15, vatten22 = vatten.buffer(1.5), vatten.buffer(22)
    for q in (vatten, vatten15, vatten22):
        shapely.prepare(q)
    for r in seg:
        if r['subtype'] == 'rail' and r['class'] == 'standard_gauge' and not any('is_tunnel' in (f['values'] or []) for f in r.get('rail_flags') or []):
            spar.append(dict(g=r['g'].intersection(ram)))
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
            elif k == 'residential' and not g.intersects(GAMMAL):
                b = 5.6
            vagar.append(dict(k=k, namn=r['namn'], g=g, b=b, enkel=enkel, noder=r['connectors'], hel=r['g']))
        elif k in GANG or k == 'track':
            gang.append(dict(k=k, g=g, b=GANG.get(k, 3), sub=r.get('subclass'), namn=r['namn']))
        else:
            continue
        # Där en väg går över vatten finns en bro
        if vatten.intersects(g) and g.intersection(vatten).length > 2:
            bro = g.intersection(vatten15)
            for d in byt_i_bitar(g.intersection(vatten22)):
                if d.geom_type == 'LineString' and d.intersection(vatten).length > 2:
                    broar.append(d)
            extra = TROTTOAR if k in MED_TROTTOAR else 0.4
            b = BREDD[k][enkelriktad(r)] if k in BREDD else GANG.get(k, 3)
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
    vagyta = vagyta.union(parkering.difference(husyta)).intersection(framkomligt).simplify(0.06).buffer(0)

    plats = unary_union([r['g'] for r in [*mark, *infra] if r['class'] in ('plaza', 'platform', 'pier') and 'Polygon' in r['g'].geom_type]
                        + [r['g'].buffer(1.2) for r in infra if r['class'] in ('platform', 'pier') and r['g'].geom_type == 'LineString'])

    def har_trottoar(v):
        # Villagator har sällan trottoar; större gator genom samhället har det
        return v['k'] in MED_TROTTOAR and (v['g'].intersects(GAMMAL) or v['k'] in ('secondary', 'tertiary'))

    trottoar = unary_union(
        [v['g'].intersection(tatort).buffer(v['b'] / 2 + TROTTOAR) for v in vagar if har_trottoar(v)]
        + [v['g'].intersection(tatort if v['k'] in ('path', 'track') else ram).buffer(v['b'] / 2) for v in gang] + [plats]
    ).buffer(1).buffer(-1)
    grus = unary_union([v['g'].difference(tatort).buffer(v['b'] / 2) for v in gang if v['k'] in ('path', 'track')])
    banvall = unary_union([v['g'].buffer(2.3) for v in spar])
    brygga = plats.intersection(vatten)
    torgyta = unary_union([r['g'] for r in mark if r['class'] == 'plaza' and 'Polygon' in r['g'].geom_type])
    trottoar = trottoar.intersection(framkomligt.union(brygga)).difference(vagyta).simplify(0.06).buffer(0)

    torg = trottoar.intersection(torgyta).buffer(0)
    trottoar = trottoar.difference(torg).buffer(0)

    storhus = unary_union([r['g'] for r in byggnader if r['g'].area > 260 and tatort.contains(r['g'].centroid)])
    planer = [r for r in mark if r['class'] == 'pitch' and 'Polygon' in r['g'].geom_type]
    gronska = unary_union([
        r['g'] for r in [*mark, *land]
        if r['class'] in ('grass', 'park', 'garden', 'playground', 'forest', 'wood', 'scrub', 'village_green', 'meadow', 'cemetery', 'pitch')
        and 'Polygon' in r['g'].geom_type
    ])
    gard = storhus.buffer(13).buffer(-9).difference(gronska)
    gard = gard.intersection(torrt).difference(unary_union([vagyta, trottoar, torg])).simplify(0.1).buffer(0)
    belagt = unary_union([vagyta, trottoar, torg, gard])
    banvall = banvall.intersection(torrt).difference(belagt).simplify(0.1).buffer(0)
    # Grusväg och en vägren av grus längs landsvägarna
    vagren = unary_union([v['g'].difference(tatort).buffer(v['b'] / 2 + 0.9) for v in vagar if v['k'] != 'residential'])
    grus = unary_union([grus, vagren]).intersection(torrt).difference(unary_union([belagt, banvall])).simplify(0.1).buffer(0)
    belagt = unary_union([belagt, banvall, grus])

    # Skog enligt OpenStreetMap, på landet även enligt satellitkartan
    def tackt(k):
        return unary_union([r['g'] for r in tacke if r['subtype'] == k and r['g'].intersects(ram)]).buffer(0).intersection(landet)

    osmskog = yta(land, 'forest', 'wood')
    aker = unary_union([yta(mark, 'farmland'), tackt('crop').difference(yta(mark, 'residential', 'industrial', 'meadow', 'cemetery'))])
    plana = unary_union([r['g'].buffer(6) for r in planer])
    skog = unary_union([osmskog, tackt('forest').difference(aker).buffer(-4).buffer(4)]).difference(plana)
    skog = skog.simplify(0.8).buffer(0)
    aker = aker.intersection(landet).difference(unary_union([skog, plana, husyta.buffer(12), belagt.buffer(1.5), vatten])).simplify(0.8).buffer(-1.5).buffer(1.5)
    # Bland villorna står träden i gräs
    skogsmark = unary_union([skog.difference(tatort), osmskog.simplify(0.8).buffer(0)]).intersection(landet).difference(unary_union([belagt, vatten, husyta.buffer(6)])).simplify(0.4).buffer(0)
    aker = aker.difference(unary_union([belagt, skogsmark])).buffer(0)
    planyta = unary_union([r['g'] for r in planer if r['taggar'].get('sport') == 'soccer' and r['g'].area > 2500]).intersection(landet).difference(unary_union([belagt, skogsmark, aker]))
    gras = torrt.difference(unary_union([belagt, skogsmark, aker, planyta])).buffer(0)
    dack = brodack.union(brygga).intersection(vatten.buffer(0.01))
    print('ytor klara', round(time.time() - start), 's', flush=True)

    # --- Kanter ----------------------------------------------------------
    inre = ram.buffer(-0.5)
    vagkant = vagyta.boundary.intersection(inre).difference(vatten.buffer(0.3))
    sten = unary_union([GAMMAL, trottoar.buffer(0.2), torg.buffer(0.2), gard.buffer(0.2)])
    kantsten = vagkant.intersection(sten)
    vagkant = vagkant.difference(sten)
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
    streck = []
    korsningar = [v['hel'].interpolate(n['at'], normalized=True) for v in vagar for n in v['noder'] or [] if antal.get(n['connector_id'], 0) >= 3]
    korsyta = unary_union([p.buffer(9) for p in korsningar])
    overgang = [g for g in gang if g['sub'] == 'crosswalk']
    overyta = unary_union([g['g'].buffer(3) for g in overgang])
    hinder = korsyta.union(overyta)
    kantlinje = []
    for v in vagar:
        if v['k'] not in ('trunk', 'primary', 'secondary', 'tertiary'):
            continue
        if not v['enkel']:
            for d in byt_i_bitar(v['g'].difference(hinder)):
                s = 1.5
                while s + 3 < d.length:
                    streck.append(substring(d, s, s + 3).simplify(0.05))
                    s += 9 if d.intersects(GAMMAL) else 12
        utom = v['g'].difference(tatort) if v['k'] != 'trunk' else v['g'].difference(GAMMAL)
        for d in byt_i_bitar(utom.difference(korsyta)):
            if d.geom_type == 'LineString' and d.length > 4:
                kantlinje += [q for o in (1, -1) for q in byt_i_bitar(d.offset_curve(o * (v['b'] / 2 - 0.22))) if q.length > 3]
    zebra = []
    for g in overgang:
        for d in byt_i_bitar(g['g'].intersection(vagyta)):
            if d.geom_type != 'LineString' or d.length < 2.5:
                continue
            a, b = d.coords[0], d.coords[-1]
            L = math.dist(a, b)
            if L < 2.5:
                continue
            ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            n = int((L - 0.5) // 1.0)
            s0 = (L - (n - 1) * 1.0) / 2
            for i in range(n):
                s = s0 + i
                zebra.append((a[0] + ux * s, a[1] + uy * s, math.atan2(uy, ux)))

    # --- Hus -------------------------------------------------------------
    smaltverk = [r['g'] for r in mark if r['class'] == 'industrial' and r['g'].contains(Point(5341, 8274))]
    smaltverk = smaltverk[0] if smaltverk else Point(0, 0).buffer(1)
    husut = []
    for r in byggnader:
        c = r['g'].centroid
        centrum = r['g'].distance(Point(60, 130)) < 480 and c.x > -230 and c.y > -420
        typ, v, h = hus(r, centrum, tatort.contains(c), smaltverk.contains(c))
        for p in byt_i_bitar(r['g'].simplify(0.15)):
            if p.geom_type == 'Polygon' and p.area > 5:
                p = shapely.geometry.polygon.orient(p)
                husut.append((p.centroid, dict(p=ytor(p)[0], t=typ, v=v, h=h, s=round(slump(r), 3), **({'n': r['namn']} if r['namn'] else {}))))
    print('hus', len(husut), flush=True)

    # --- Träd ------------------------------------------------------------
    vagnara = unary_union([v['g'] for v in vagar if v['k'] != 'service'])
    hinder = unary_union([vagyta.buffer(0.7), husyta.buffer(1.8), vatten.buffer(0.8), banvall.buffer(2.5), plana])
    shapely.prepare(hinder)
    trad = [(r['g'].x, r['g'].y) for r in land if r['class'] == 'tree' and ram.contains(r['g']) and not hinder.contains(r['g'])]
    fri = unary_union([hinder, trottoar.buffer(1), vagyta.difference(GAMMAL).buffer(3.5), husyta.difference(GAMMAL).buffer(5)])
    tradskog = skog.intersection(ram).difference(fri)
    rnd = np.random.default_rng(461)
    gran = []
    steg = 8.5
    for r in rutor:
        x0, y0, x1, y1 = ruta_box(*r).bounds
        x, y = [q.ravel() for q in np.meshgrid(np.arange(x0, x1, steg), np.arange(y0, y1, steg))]
        x, y = x + rnd.random(len(x)) * steg, y + rnd.random(len(x)) * steg
        ok = (x < x1) & (y < y1) & shapely.contains_xy(tradskog.intersection(ruta_box(*r)), x, y)
        x, y = x[ok], y[ok]
        stad = shapely.contains_xy(GAMMAL, x, y)
        # Glesare skog en bit från vägen, där den ändå skyms
        d = shapely.distance(shapely.points(x, y), vagnara)
        ok = stad | (rnd.random(len(x)) < np.where(d < 45, 1, np.where(d < 110, 0.55, 0.28)))
        # Barrskog och lövskog växlar i stora fält
        falt = np.sin(x * 0.011 + 1.7 * np.sin(y * 0.006)) + np.sin(y * 0.013 + 1.3 * np.sin(x * 0.007)) + rnd.normal(0, 0.55, len(x))
        # Bland husen är träden mest lövträd
        barr = ~stad & (falt > np.where(shapely.contains_xy(tatort, x, y), 1.1, -0.75))
        trad += list(zip(x[ok & ~barr], y[ok & ~barr]))
        gran += list(zip(x[ok & barr], y[ok & barr]))
    # Trädgårdar: några träd och buskar runt villorna på landet och i Vargön
    tomt = unary_union([p.buffer(17) for p, h in husut if h['t'] == 'villa' and not GAMMAL.contains(p)]).difference(unary_union([fri, husyta.buffer(3.5), belagt.buffer(1.5), skog]))
    x0, y0, x1, y1 = tomt.bounds
    x, y = [q.ravel() for q in np.meshgrid(np.arange(x0, x1, 13), np.arange(y0, y1, 13))]
    x, y = x + rnd.random(len(x)) * 13, y + rnd.random(len(x)) * 13
    ok = shapely.contains_xy(tomt, x, y) & (rnd.random(len(x)) < 0.5)
    trad += list(zip(x[ok], y[ok]))
    print('träd', len(trad), 'barrträd', len(gran), flush=True)

    # --- Lyktstolpar och kantstolpar (utsmyckning, finns inte i OSM-datan) -----------
    lyktor, stolpar = [], []
    nat = {}
    fritt = trottoar.buffer(-0.25).difference(husyta.buffer(0.8)).difference(overyta)
    ren = tatort.difference(unary_union([GAMMAL, vagyta.buffer(0.3), husyta.buffer(1.2), vatten]))
    shapely.prepare(fritt), shapely.prepare(ren)

    def ledig(x, y, r):
        c = int(x // 25), int(y // 25)
        return all(math.dist((x, y), q) > r for a in (-1, 0, 1) for b in (-1, 0, 1) for q in nat.get((c[0] + a, c[1] + b), []))

    vagfri = vagyta.buffer(0.4)
    shapely.prepare(vagfri), shapely.prepare(torrt)
    for v in vagar:
        for g in byt_i_bitar(v['g']):
            if v['k'] in MED_TROTTOAR:
                s, sida = 14, 1
                gammal = g.intersects(GAMMAL)
                while s < g.length - 6:
                    a, b = g.interpolate(s), g.interpolate(s + 0.5)
                    dx, dy = (b.x - a.x) / 0.5, (b.y - a.y) / 0.5
                    o = v['b'] / 2 + 0.7
                    x, y = a.x - dy * o * sida, a.y + dx * o * sida
                    if (shapely.contains_xy(fritt, x, y) or shapely.contains_xy(ren, x, y)) and ledig(x, y, 22):
                        lyktor.append((x, y, math.atan2(-dx * sida, dy * sida)))
                        nat.setdefault((int(x // 25), int(y // 25)), []).append((x, y))
                    s += 32 if gammal else 42
                    if gammal:
                        sida = -sida
            if v['k'] in ('trunk', 'primary', 'secondary', 'tertiary'):
                for s in np.arange(25, g.length - 5, 50):
                    a, b = g.interpolate(s), g.interpolate(s + 0.5)
                    dx, dy = (b.x - a.x) / 0.5, (b.y - a.y) / 0.5
                    for sida in (1, -1):
                        o = v['b'] / 2 + 0.75
                        x, y = a.x - dy * o * sida, a.y + dx * o * sida
                        if not shapely.contains_xy(tatort, x, y) and not shapely.contains_xy(vagfri, x, y) and torrt.contains(Point(x, y)):
                            stolpar.append((x, y, math.atan2(dy, dx)))

    # --- Terräng -----------------------------------------------------------
    nivaer = [(laga, KANAL), (hoga, VANERN)]
    bx, by, z = terrang(rutor, dem, vatten, nivaer, fors, husyta, skog, [*vagar, *spar], broar, [r['g'] for r in planer if r['taggar'].get('sport') == 'soccer' and r['g'].area > 2500 and landet.contains(r['g'].centroid)])

    def hojd(x, y):
        fx, fy = (x - bx) / RUTA, (y - by) / RUTA
        i, j = min(int(fx), z.shape[1] - 2), min(int(fy), z.shape[0] - 2)
        u, v = fx - i, fy - j
        return float(z[j, i] * (1 - u) * (1 - v) + z[j, i + 1] * u * (1 - v) + z[j + 1, i] * (1 - u) * v + z[j + 1, i + 1] * u * v)

    # --- Föremål som finns utritade i OSM --------------------------------------
    saker = []
    vid = {'bench': 'bank', 'fountain': 'fontan', 'artwork': 'konst', 'traffic_signals': 'signal', 'bus_stop': 'busstopp', 'power_tower': 'kraftstolpe', 'mobile_phone_tower': 'mast'}
    vagtrad = STRtree([v['g'] for v in vagar])
    ledningar = [r['g'].intersection(ram) for r in infra if r['class'] == 'power_line']
    for r in infra:
        if r['class'] not in vid or not ram.contains(r['g']):
            continue
        p = r['g'].centroid
        if r['class'] in ('power_tower', 'mobile_phone_tower'):
            if vagyta.contains(p) or vatten.contains(p):
                continue
            rikt = 0
            nara = min(ledningar, key=lambda q: q.distance(p), default=None)
            if nara is not None and nara.distance(p) < 5:
                s = nara.project(p)
                a, b = nara.interpolate(max(0, s - 8)), nara.interpolate(s + 8)
                rikt = math.atan2(b.y - a.y, b.x - a.x)
            saker.append((vid[r['class']], p.x, p.y, rikt))
            continue
        if not karna.contains(p):
            continue
        v = vagar[int(vagtrad.nearest(p))]
        s0 = v['g'].project(p)
        a, b = v['g'].interpolate(max(0, s0 - 1)), v['g'].interpolate(s0 + 1)
        L = math.dist((a.x, a.y), (b.x, b.y)) or 1
        dx, dy = (b.x - a.x) / L, (b.y - a.y) / L
        if r['class'] == 'traffic_signals':
            # Punkten ligger i körbanan; stolpen ställs på höger sida
            p = Point(p.x + dy * (v['b'] / 2 + 0.6), p.y - dx * (v['b'] / 2 + 0.6))
        elif vagfri.contains(p):
            continue
        if husyta.contains(p) or vatten.contains(p):
            continue
        saker.append((vid[r['class']], p.x, p.y, math.atan2(dy, dx)))

    gator = [
        (d, dict(k=v['k'], b=v['b'], **({'n': v['namn']} if v['namn'] else {})))
        for v in [*vagar, *[g for g in gang if g['k'] == 'pedestrian']]
        for d in byt_i_bitar(v['g']) if d.geom_type == 'LineString' and d.length > 1
    ]

    # --- Skriv rutorna --------------------------------------------------------
    klipp = Klippare(rutor)
    filer = {r: {} for r in rutor}
    for namn, g in dict(torg=torg, land=torrt, vag=vagyta, trottoar=trottoar, gard=gard, gras=gras, grus=grus, banvall=banvall, aker=aker, skogsmark=skogsmark, planyta=planyta).items():
        for r, d in klipp(g, 'Polygon').items():
            filer[r][namn] = d
    for namn, g in dict(klippa=klippa, kantsten=kantsten, vagkant=vagkant, kaj=kaj, brokant=brokant, racke=racke).items():
        for r, d in klipp(g, 'LineString').items():
            filer[r][namn] = d

    def ruta_for(x, y):
        return math.floor((x - X0) / SIDA), math.floor((y - Y0) / SIDA)

    def per_ruta(namn, lista, plats_, skriv):
        for r in rutor:
            filer[r][namn] = []
        for q in lista:
            r = ruta_for(*plats_(q))
            if r in filer:
                filer[r][namn].append(skriv(q))

    def mitt(g):
        p = g.interpolate(0.5, normalized=True)
        return p.x, p.y

    per_ruta('streck', streck, mitt, lambda g: platta(g.coords))
    per_ruta('kantlinje', [], mitt, None)
    for r, d in klipp(shapely.GeometryCollection(kantlinje), 'LineString').items():
        filer[r]['kantlinje'] = d
    for r, d in klipp(unary_union([v['g'] for v in spar]).difference(vatten), 'LineString').items():
        filer[r]['rals'] = d
    per_ruta('zebra', zebra, lambda q: q[:2], lambda q: [*platta([q[:2]]), round(q[2], 3)])
    per_ruta('hus', husut, lambda q: (q[0].x, q[0].y), lambda q: q[1])
    per_ruta('trad', trad, lambda q: q, lambda q: platta([q]))
    per_ruta('gran', gran, lambda q: q, lambda q: platta([q]))
    per_ruta('lyktor', lyktor, lambda q: q[:2], lambda q: [*platta([q[:2]]), round(q[2], 3)])
    per_ruta('stolpar', stolpar, lambda q: q[:2], lambda q: [*platta([q[:2]]), round(q[2], 3)])
    per_ruta('saker', saker, lambda q: q[1:3], lambda q: [q[0], *platta([q[1:3]]), round(q[3], 3)])
    per_ruta('planer', [r for r in planer if r['taggar'].get('sport') == 'soccer' and landet.contains(r['g'].centroid)], lambda r: (r['g'].centroid.x, r['g'].centroid.y), lambda r: ytor(r['g'])[0][0])
    kraft = []
    for g in ledningar:
        for d in byt_i_bitar(g):
            c = list(d.coords)
            kraft += [LineString(q) for q in zip(c, c[1:])]
    per_ruta('kraft', kraft, mitt, lambda g: platta(g.coords))

    vattenlager = [*klipp(laga, 'Polygon').items()], [*klipp(hoga, 'Polygon').items()]
    for r in rutor:
        filer[r]['vatten'] = []
    for lager, niva in zip(vattenlager, (KANAL, VANERN)):
        for r, d in lager:
            filer[r]['vatten'] += [dict(p=p, y=round((niva - NOLL) * 100)) for p in d]
    for r, d in klipp(fors, 'Polygon').items():
        filer[r]['vatten'] += [dict(p=p) for p in d]
    for d in dammar:
        if d.is_empty:
            continue
        lagst = np.nanmin([hojd(*q) for g in byt_i_bitar(d) if g.geom_type == 'Polygon' for q in g.exterior.coords])
        for r, bit in klipp(d, 'Polygon').items():
            filer[r]['vatten'] += [dict(p=p, y=round((lagst - 0.5 - NOLL) * 100)) for p in bit]

    gatutrad = STRtree([g for g, _ in gator])
    n1 = round(SIDA / RUTA)
    mapp = ROT / 'public' / 'karta'
    mapp.mkdir(parents=True, exist_ok=True)
    for f in mapp.glob('*.json'):
        f.unlink()
    storlek = 0
    for r in rutor:
        f = filer[r]
        b = klipp.box[r]
        # Gatorna får gå en bit utanför rutan, så att avstånd till gata stämmer vid kanten
        f['gator'] = []
        for i in sorted(gatutrad.query(b.buffer(40), predicate='intersects')):
            g, info = gator[i]
            for d in byt_i_bitar(g.intersection(b.buffer(40)).simplify(0.15)):
                if d.geom_type == 'LineString':
                    f['gator'].append(dict(**info, p=platta(d.coords)))
        # Höjder med en ram av grannrutornas punkter, för mjuka normaler i skarven
        a, c = round((b.bounds[0] - bx) / RUTA), round((b.bounds[1] - by) / RUTA)
        jj, ii = np.mgrid[c - 1:c + n1 + 2, a - 1:a + n1 + 2]
        zz = z[np.clip(jj, 0, z.shape[0] - 1), np.clip(ii, 0, z.shape[1] - 1)]
        inre_z = z[c:c + n1 + 1, a:a + n1 + 1]
        kant = inre_z[np.clip(jj - c, 0, n1), np.clip(ii - a, 0, n1)]
        f['z'] = [round((q - NOLL) * 100) for q in np.where(np.isnan(zz), kant, zz).flat]
        fil = mapp / f'{r[0]}_{r[1]}.json'
        fil.write_text(json.dumps(f, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
        storlek += fil.stat().st_size

    index = dict(
        kalla='© OpenStreetMaps bidragsgivare (ODbL), via Overture Maps Foundation. Höjder: Copernicus DEM GLO-30. Marktäcke: ESA WorldCover (CC BY 4.0)',
        mitt=[LON0, LAT0], x0=X0, y0=Y0, sida=SIDA, ruta=RUTA,
        rutor=[[*r, int(r in kor)] for r in rutor],
        fors=[[y, round((h - NOLL) * 100)] for y, h in FORS],
        rutt=platta(dit.simplify(0.8).coords),
    )
    (mapp / 'index.json').write_text(json.dumps(index, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    (mapp / 'fjarr.json').write_text(json.dumps(fjarran(dem, tacke), separators=(',', ':')), encoding='utf-8')
    print(f'{storlek / 1e6:.2f} MB i {len(rutor)} rutor')


if __name__ == '__main__':
    if '--ny' in sys.argv and CACHE.exists():
        for f in CACHE.glob('*.parquet'):
            f.unlink()
    hamta()
    bygg()
