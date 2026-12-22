"""Use a whole, newer weekday Seoul Metro line, never splice competing schedules."""
from collections import defaultdict, Counter
import csv
import io
import math

def trains(blob):
    try:
        text = blob.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = blob.decode('cp949')
    rows = csv.reader(io.StringIO(text, newline=''))
    header = next(rows)
    if header[1:10] != ['호선','역사코드','역사명','주중주말','방향','급행여부','열차코드','열차도착시간','열차출발시간']:
        raise ValueError('Unrecognized metro schema')
    services = defaultdict(list)
    for row in rows:
        if not row or row[4] != 'DAY':
            continue
        _, line, _, _, _, direction, _, train, _, _, origin, dest = row[:12]
        if len(line)==1 and line in '123456789' and train:
            services['서울'+line+'호선', train, origin, dest].append(row)
    return services

def overlay(net, base, blob, stamp, norm, seconds):
    lookup = {}
    reference = defaultdict(set)
    kinds = {}
    dates = {}
    def station(name):
        return {'신길온천':'능길', '당고개':'불암산'}.get(norm(name), norm(name))
    for label, day, ids in base:
        line = label.split()[0]
        dates[line] = max(dates.get(line,''), day)
        reference[line].update(ids)
        kinds[line,ids] = label
        for i in ids:
            lookup[line, station(net['stops'][i][0])] = i
    candidates = defaultdict(lambda: defaultdict(set))
    totals = Counter()
    for (line,train,origin,dest), rows in trains(blob).items():
        if stamp <= dates.get(line, stamp):
            continue
        totals[line] += 1
        pts = []
        for r in rows:
            idx = lookup.get((line,station(r[3])))
            arr, dep = seconds(r[8]), seconds(r[9])
            # The Seoul file marks skipped express stops by a zero arrival.
            # Midnight after service is 24:xx, not 00:xx.
            if arr == 0 and dep:
                continue
            if dep == 0 and arr:
                dep = None
            if arr is None:
                arr = dep
            if dep is None:
                dep = arr
            if idx is None or not arr or not dep or not 0 <= dep-arr <= 1800:
                break
            pts.append((arr,dep,idx))
        else:
            pts.sort()
            if len(pts) < 2:
                continue
            ids = tuple(p[2] for p in pts)
            if lookup.get((line,station(origin))) != ids[0] or lookup.get((line,station(dest))) != ids[-1]:
                continue
            for (_,prev,i),(arr,_,j) in zip(pts,pts[1:]):
                dt = arr-prev
                km = math.dist(net['stops'][i][1:3],net['stops'][j][1:3])*.001
                if i == j or not 0 < dt <= 3600 or km > 2+dt*.055:
                    break
            else:
                label = line+' 급행' if any(row[6]=='1' for row in rows) else kinds.get((line,ids),line)
                candidates[line][label,stamp,ids].add(tuple((a,b) for a,b,_ in pts))

    accepted = {}
    for line, total in totals.items():
        new = candidates[line]
        old = [k for k in base if k[0].split()[0]==line]
        count = sum(map(len,new.values()))
        before = sum(len(base[k]) for k in old)
        covered = {i for _,_,ids in new for i in ids}
        if (not reference[line] <= covered or not .93*before <= count <= 1.35*before
            or count < total*.99 or not {k[0] for k in old} <= {k[0] for k in new}):
            print('::warning::Retaining KRIC',line, count, total, before, 'absent stops',len(reference[line]-covered))
            continue
        for key in old:
            del base[key]
        base.update(new)
        accepted[line] = stamp
        print('Seoul Metro',line,stamp,count,'weekday trains, previously',before,'excluded',total-count)
    net['seoulDates'] = accepted
    if not accepted and totals:
        raise ValueError('No validated Seoul timetable')
