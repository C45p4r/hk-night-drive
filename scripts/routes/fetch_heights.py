"""
Fetches SRTM heights (OpenTopoData, srtm30m) for the hill streets on the M7 routes,
into <dir>/heights.json, which export_routes.py reads. Usage: python3 fetch_heights.py <dir>
"""
import json, os, sys, time, urllib.request
here = sys.argv[1]
src = os.path.dirname(__file__)
sys.argv = ['x', here]
code = open(os.path.join(src, 'export_routes.py')).read().split('\nroutes = {}')[0]
exec(code)
pts = set()
for key, cp in CAR_PARKS.items():
    start = ways[EXITS[cp['exit']]][1][0]
    n = nearest(cp['at'], lambda t: t.get('highway') not in ('motorway', 'motorway_link', 'trunk'))[1]
    for path in (route(start, n), route(n, END)):
        for p, w in path:
            if street_name(ways[w][0])[0] in HILL:
                pts.add(p)
pts = sorted(pts)
out = {}
for i in range(0, len(pts), 90):
    batch = pts[i:i + 90]
    q = '|'.join(f'{a},{b}' for a, b in batch)
    req = urllib.request.Request(f'https://api.opentopodata.org/v1/srtm30m?locations={q}', headers={'User-Agent': 'map-research-client'})
    res = json.load(urllib.request.urlopen(req, timeout=60))['results']
    for p, r in zip(batch, res):
        out[f'{p[0]},{p[1]}'] = r['elevation']
    time.sleep(1.2)
json.dump(out, open(os.path.join(here, 'heights.json'), 'w'))
print(len(out), 'heights')
