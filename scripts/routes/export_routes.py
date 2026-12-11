"""
Exports the M7 routes (docs/refs/README.md, "M7 checkpoint 1") from OpenStreetMap
data into src/drive/routes/data.ts.

Inputs (download with fetch_osm.sh, both from the Overpass API):
  roads.json   ways with highway tags around North Point, Tin Hau and Tai Hang (out tags geom)
  nodes.json   signal, crossing, stop and barrier nodes in the same box
  heights.json optional SRTM heights (lat,lon -> m) for the hill streets, from fetch_heights.py

Usage: python3 scripts/routes/export_routes.py <dir with roads.json, nodes.json> > src/drive/routes/data.ts

Each route has two legs:
  there: from where the exit leaves the westbound Corridor to the car park entrance
  back:  from the car park to where the route joins Route 4 westbound again
Points are metres east (x) and north (y) of the leg's first point, simplified to
0.3 m. Heights are metres relative to the Corridor's main deck: the slip roads go
from the deck down to street level, the streets on the flat sit at ground level, and
the hill streets follow SRTM heights, smoothed (SRTM over a dense city reads roofs,
so it is used only up the hill; the flat streets are held at ground).

© OpenStreetMap contributors, ODbL 1.0.
"""
import json, math, os, sys

sys.path.insert(0, os.path.dirname(__file__))
here = sys.argv[1]
sys.argv = ['router', os.path.join(here, 'roads.json')]
exec(open(os.path.join(os.path.dirname(__file__), 'router.py')).read())

NODES = json.load(open(os.path.join(here, 'nodes.json')))['elements']
HEIGHTS = {}
hp = os.path.join(here, 'heights.json')
if os.path.exists(hp):
    HEIGHTS = {tuple(map(float, k.split(','))): v for k, v in json.load(open(hp)).items()}

# Ground below the main deck, as the city stands (city/blocks.ts: DECK_HEIGHT − 2), and
# the slip road's own drop where a leg leaves or joins (road/layout.ts: SPLIT.drop).
GROUND = -10.0
SLIP_DROP = -1.1
# Height of the flat ground above sea level, which the hill heights are measured from (m).
SEA_GROUND = 4.0
# Steepest grade kept (Tai Hang Road climbs about 90 m in 700 m).
MAX_GRADE = 0.14
HILL = {
    'Tai Hang Road', 'Tai Hang Road Flyover', 'Lai Tak Tsuen Road', 'Cloud View Road', 'Yee King Road',
    'Tung Lo Wan Drive', 'Fuk Kwan Avenue',
}

EXITS = {'6': 26994570, '6B': 909080895}
CAR_PARKS = {
    'A': dict(name='Tin Hau Car Park', zh='天后停車場', at=(22.2826489, 114.1916949), exit='6B', osm='node 1003282467'),
    'B': dict(name='City Garden car park', zh='城市花園停車場', at=(22.29072, 114.19375), exit='6', osm='relation 16133346'),
    'C': dict(name='Lai Tak Tsuen car park', zh='勵德邨停車場', at=(22.2784775, 114.1942577), exit='6B', osm='node 1003282413'),
}

ref4 = {p for wid, (t, pts) in ways.items() if t.get('ref') == '4' and t.get('highway') in ('motorway', 'trunk') for p in pts}
iec_wb = {p for wid, (t, pts) in ways.items() if t.get('highway') == 'motorway' and t.get('ref') == '4' and pts[-1][1] < pts[0][1] for p in pts}
END = min(iec_wb, key=lambda q: q[1])

node_tags = {}
for n in NODES:
    node_tags[(n['lat'], n['lon'])] = n.get('tags', {})


def street_name(t):
    en = t.get('name:en') or ''
    zh = t.get('name:zh') or ''
    if not en and t.get('name'):
        parts = t['name'].split(' ', 1)
        zh, en = (parts[0], parts[1]) if len(parts) == 2 and not parts[0].isascii() else ('', t['name'])
    return en, zh


def leg(points_ways, cut_at_route4=False):
    """points_ways: [(start, None)] + [(point, way id), …]. Returns the leg as data."""
    if cut_at_route4:
        for i, (p, w) in enumerate(points_ways):
            if i > 0 and p in ref4:
                points_ways = points_ways[: i + 1]
                break
    lat0, lon0 = points_ways[0][0]
    kx = 111320 * math.cos(math.radians(lat0))
    ky = 110574

    def local(p):
        return ((p[1] - lon0) * kx, (p[0] - lat0) * ky)

    pts = [local(p) for p, _ in points_ways]
    wids = [w for _, w in points_ways]
    s = [0.0]
    for a, b in zip(pts, pts[1:]):
        s.append(s[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))

    # Streets: runs of one way name (with the same lanes and class).
    streets = []
    for i in range(1, len(pts)):
        t = ways[wids[i]][0]
        en, zh = street_name(t)
        kind = 'roundabout' if t.get('junction') in ('roundabout', 'circular') else t.get('highway')
        lanes = int(t.get('lanes', '0').split(';')[0] or 0) or (2 if t.get('oneway') == 'yes' else 2)
        oneway = t.get('oneway') == 'yes' or kind == 'roundabout' or t.get('highway') == 'motorway'
        key = (en, kind, lanes, oneway)
        if streets and streets[-1]['key'] == key:
            streets[-1]['to'] = s[i]
            streets[-1]['ways'].add(wids[i])
        else:
            streets.append(dict(key=key, en=en, zh=zh, kind=kind, lanes=lanes, oneway=oneway, frm=s[i - 1], to=s[i], ways={wids[i]}))

    # Features on the path's own nodes.
    feats = []
    for i, (p, _) in enumerate(points_ways):
        t = node_tags.get(p)
        if not t:
            continue
        if t.get('highway') == 'traffic_signals':
            feats.append(dict(s=s[i], kind='signals'))
        elif t.get('highway') == 'crossing' or t.get('crossing'):
            feats.append(dict(s=s[i], kind='crossing'))
        elif t.get('highway') in ('stop', 'give_way'):
            feats.append(dict(s=s[i], kind=t['highway']))
        elif t.get('barrier'):
            feats.append(dict(s=s[i], kind='barrier', what=t['barrier']))

    # Heights: links ramp between the slip road and the ground, the flat streets sit on
    # the ground, the hill streets follow SRTM (smoothed) where there is any.
    raw = []
    for i, (p, _) in enumerate(points_ways):
        t = ways[wids[i]][0] if wids[i] else ways[wids[1]][0]
        en, _ = street_name(t)
        h = t.get('highway')
        if h == 'motorway' or (t.get('ref') == '4'):
            raw.append(('deck', None))
        elif h in ('motorway_link', 'trunk_link', 'primary_link') or 'Flyover' in en or t.get('bridge') == 'yes':
            raw.append(('link', None))
        elif en in HILL and HEIGHTS:
            q = min(HEIGHTS, key=lambda k: (k[0] - p[0]) ** 2 + (k[1] - p[1]) ** 2)
            raw.append(('hill', GROUND + max(0.0, HEIGHTS[q] - SEA_GROUND)))
        else:
            raw.append(('ground', GROUND))
    y = [None] * len(raw)
    for i, (k, v) in enumerate(raw):
        if k == 'deck':
            y[i] = SLIP_DROP
        elif k in ('ground', 'hill'):
            y[i] = v
    # Links: straight ramps between their known ends.
    i = 0
    while i < len(y):
        if y[i] is None:
            j = i
            while j < len(y) and y[j] is None:
                j += 1
            a = y[i - 1] if i > 0 else SLIP_DROP
            b = y[j] if j < len(y) else SLIP_DROP
            sa = s[i - 1] if i > 0 else s[0]
            sb = s[j] if j < len(y) else s[-1]
            for q in range(i, j):
                f = (s[q] - sa) / max(1e-6, sb - sa)
                y[q] = a + (b - a) * f
            i = j
        else:
            i += 1
    # Smooth over 120 m so no step is steeper than a real road.
    ys = []
    for i in range(len(y)):
        num = den = 0.0
        for j in range(len(y)):
            d = abs(s[j] - s[i])
            if d < 60:
                w = 1 - d / 60
                num += y[j] * w
                den += w
        ys.append(num / den)
    if raw[0][0] == 'deck':
        ys[0] = SLIP_DROP
    if cut_at_route4:
        ys[-1] = SLIP_DROP
    # No grade steeper than MAX_GRADE: clamp forward, then back (the ends stay put).
    for order in (range(1, len(ys)), range(len(ys) - 2, -1, -1)):
        for i in order:
            j = i - 1 if order.step == 1 else i + 1
            if (i == 0 and raw[0][0] == 'deck') or (i == len(ys) - 1 and cut_at_route4):
                continue
            lim = MAX_GRADE * abs(s[i] - s[j])
            ys[i] = min(ys[j] + lim, max(ys[j] - lim, ys[i]))

    # Simplify (keeping every street change and feature).
    keep = {0, len(pts) - 1}
    marks = {round(st['frm'], 3) for st in streets} | {round(f['s'], 3) for f in feats}
    for i in range(len(pts)):
        if round(s[i], 3) in marks:
            keep.add(i)

    def rdp(i, j):
        if j <= i + 1:
            return
        ax, ay = pts[i]
        bx, by = pts[j]
        L = math.hypot(bx - ax, by - ay) or 1e-9
        best, bi = 0, None
        for q in range(i + 1, j):
            px, py = pts[q]
            d = abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / L
            dy = abs(ys[q] - (ys[i] + (ys[j] - ys[i]) * (s[q] - s[i]) / max(1e-6, s[j] - s[i])))
            d = max(d, dy * 2)
            if d > best:
                best, bi = d, q
        if best > 0.3:
            keep.add(bi)
            rdp(i, bi)
            rdp(bi, j)

    ks = sorted(keep)
    for a, b in zip(ks, ks[1:]):
        rdp(a, b)
    ks = sorted(keep)
    return dict(
        points=[(round(pts[i][0], 2), round(pts[i][1], 2), round(ys[i], 2)) for i in ks],
        length=round(s[-1], 1),
        streets=[dict(en=st['en'], zh=st['zh'], kind=st['kind'], lanes=st['lanes'], oneway=st['oneway'], frm=round(st['frm'], 1), to=round(st['to'], 1), ways=sorted(st['ways'])) for st in streets],
        features=[dict(f, s=round(f['s'], 1)) for f in feats],
        origin=(lat0, lon0),
    )


def full(path, start):
    return [(start, None)] + path


routes = {}
for key, cp in CAR_PARKS.items():
    start = ways[EXITS[cp['exit']]][1][0]
    n = nearest(cp['at'], lambda t: t.get('highway') not in ('motorway', 'motorway_link', 'trunk'))[1]
    there = route(start, n)
    back = route(n, END)
    assert there and back, key
    routes[key] = dict(cp, there=leg(full(there, start)), back=leg(full(back, n), cut_at_route4=True))

print('/**')
print(' * The M7 routes off the Corridor, exported from OpenStreetMap by')
print(' * scripts/routes/export_routes.py (docs/refs/README.md, "M7 checkpoint 1"). Generated: do not edit.')
print(' *')
print(' * Points are [east, north, height] in metres: east and north from the leg\'s first')
print(' * point, height relative to the Corridor\'s main deck. Street spans and features are')
print(' * metres along the leg.')
print(' *')
print(' * © OpenStreetMap contributors, ODbL 1.0 (CREDITS.md).')
print(' */')
print("import type { RouteData } from './types';")
print()
print("export const ROUTE_DATA: Record<'A' | 'B' | 'C', RouteData> = " + json.dumps({
    k: dict(id=k, name=v['name'], zh=v['zh'], exit=v['exit'], osm=v['osm'], there=v['there'], back=v['back']) for k, v in routes.items()
}, ensure_ascii=False, indent=1) + ';')
for k, v in routes.items():
    for lg in ('there', 'back'):
        d = v[lg]
        print(f"// {k} {lg}: {d['length']} m, {len(d['points'])} points, {len(d['streets'])} streets, {len(d['features'])} features", file=sys.stderr)
