import json, heapq, math, sys
D=json.load(open(sys.argv[1]))['elements']
DRIVE={'motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','unclassified','residential','service'}
adj={}; info={}
def dist(a,b):
    return math.hypot((a[0]-b[0])*111000,(a[1]-b[1])*111000*math.cos(math.radians(22.28)))
ways={}
for e in D:
    t=e.get('tags',{}); h=t.get('highway')
    if e['type']!='way' or h not in DRIVE or 'geometry' not in e: continue
    if t.get('access') in('private','no') or t.get('motor_vehicle')=='no' or t.get('service') in('driveway',) : pass
    pts=[(p['lat'],p['lon']) for p in e['geometry']]
    ow=t.get('oneway'); rb=t.get('junction') in('roundabout','circular')
    fwd=True; back=not(ow in('yes','1') or rb or h in('motorway',) )
    if ow=='-1': fwd,back=False,True
    ways[e['id']]=(t,pts)
    for a,b in zip(pts,pts[1:]):
        w=dist(a,b)*(1.0 if h!='service' else 3.0)
        if fwd: adj.setdefault(a,[]).append((b,w,e['id']))
        if back: adj.setdefault(b,[]).append((a,w,e['id']))
def nearest(p, pred=None):
    best=None
    for wid,(t,pts) in ways.items():
        if pred and not pred(t): continue
        for q in pts:
            if q in adj:
                d=dist(p,q)
                if best is None or d<best[0]: best=(d,q,wid)
    return best
def route(a,b):
    pq=[(0,a,None,None)]; prev={}; seen=set()
    while pq:
        d,u,pu,wid=heapq.heappop(pq)
        if u in seen: continue
        seen.add(u); prev[u]=(pu,wid)
        if u==b: break
        for v,w,wi in adj.get(u,[]):
            if v not in seen: heapq.heappush(pq,(d+w,v,u,wi))
    if b not in prev: return None
    path=[];u=b
    while u!=a:
        pu,wid=prev[u]; path.append((u,wid)); u=pu
    path.reverse(); return path
def describe(path,a):
    out=[];cur=None;length=0;last=a
    for u,wid in path:
        t=ways[wid][0]
        name=t.get('name:en') or t.get('name') or f"({t.get('highway')})"
        key=(name,t.get('junction',''))
        seg=dist(last,u); last=u
        if cur and cur[0]==key: cur[1]+=seg; cur[2].add(wid)
        else:
            if cur: out.append(cur)
            cur=[key,seg,{wid},t]
    if cur: out.append(cur)
    tot=0
    for (name,j),L,ids,t in out:
        tot+=L
        print(f"  {name}{' ['+j+']' if j else ''}: {L:.0f} m  ({t.get('highway')}, lanes {t.get('lanes','?')}, oneway {t.get('oneway','-')}, ways {sorted(ids)[:3]})")
    print(f"  total {tot:.0f} m")
