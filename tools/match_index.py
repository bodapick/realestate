"""One row per traded band. Personal criteria never leave the browser."""
from location import grade

def compile_matches(catalog,stats,atlas,context,peers,rolling):
    end=catalog['months'][-1]
    feed=catalog.get('feed') or {}
    if feed and (rolling.get('asof')!=feed['asof'] or rolling['end']!=end):
        raise ValueError('Stale contract snapshot')
    stations=atlas['stations']
    station_id={tuple(v[1:3]):i for i,v in enumerate(stations)}
    places=[]
    schools=[];school_id={}
    for i,a in enumerate(catalog['names']):
        near=context['nearby'].get(str(i))
        if not near or a[9]!=1:
            places.append(None)
            continue
        rail,school,park,clinic,shop=near[:5]
        school_no=None
        if school:
            key=tuple(school[1:4])
            if key not in school_id:
                school_id[key]=len(schools);schools.append(key)
            school_no=school_id[key]
        places.append([grade(a,atlas,near),station_id.get(tuple(rail[2:4])) if rail else None,
                       rail[0] if rail else None,school_no,school[0] if school else None,
                       shop[0] if shop else None,park[0] if park else None,clinic[0] if clinic else None])
    common=dict(end=end,asof=feed.get('asof'),stations=stations,edges=[e[:3] for e in atlas['edges']],
                schools=schools,places=places,history={k:r['history'][-1] for k,r in stats['audit'].items() if r['history']})
    complete={(i,b):six[0] for i,t,b,_,_,_,_,six,_ in stats['rank'] if not t and b>=0 and six}
    groups=[[],[]]
    for i,t,b,day,size,price,_,six,_ in (rolling if feed else stats)['rank']:
        if b<0 or not six or catalog['names'][i][0] in feed.get('skipped',[]):continue
        row=[i,b,size,six[0],six[1],day,price,six[4]]
        if not t:
            p=stats['pred'].get(str(i),{}).get(str(b))
            peer=peers['peers'].get(str(i),{}).get(str(b))
            row.extend([p[3] if p else None,complete.get((i,b)),peer[4] if peer else None,bool(peer and peer[5])])
        groups[t].append(row)
    common['tests']={k:r['by']['12'] for k,r in stats['audit'].items()}
    return {'fitPlaces':common,**{name:dict(end=end,asof=feed.get('asof'),rows=rows)
             for name,rows in zip(['fitSale','fitRent'],groups)}}
