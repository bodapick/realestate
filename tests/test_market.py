"""Offline source, date boundary and apartment identity checks."""
import json,sys,unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
import market_inputs as m
from current import read
import stages
from insights import stabilize,trend,activity,pulse,refine,surge_review
from collections import Counter

class EconomyTests(unittest.TestCase):
    def test_floor_mix(self):
        from insights import floor_mix
        sample=[(2,90,1),(4,100,5),(6,110,10)]
        self.assertAlmostEqual(floor_mix(sample,100),.35*__import__('math').log(1.05))
        self.assertEqual(floor_mix(sample+[(4,130,11)],100),0)
        self.assertEqual(floor_mix(sample[:2],100),0)
        self.assertEqual(floor_mix([(1,80,0),*sample[1:]],100),0)
        self.assertEqual(floor_mix(sample,110),0)
        self.assertEqual(trend([(2,59,sample)],6),trend([(2,59,sample+[(7,80,2)])],6))

    def test_price_mix(self):
        from insights import price_mix,tier_effect
        sample=[(1,42000,1,0),(2,45000,7,0),(4,48000,12,1)]
        before,corrected=price_mix(sample,45000)
        self.assertGreater(before,0)
        self.assertEqual(corrected,before)  # no double count
        sample[0]=(1,42000,1,1)
        self.assertEqual(price_mix(sample,45000),(before,0))
        self.assertEqual(tier_effect(45000,10,0),.01)
        self.assertEqual(tier_effect(10000,100,0),0)
        self.assertEqual(tier_effect(10000,100,-.01),-.01)
        self.assertEqual(price_mix([t[:3] for t in sample],45000),(before,None))
        sample[2]=(4,48000,12,0)
        self.assertAlmostEqual(price_mix(sample,45000)[1],.25*__import__('math').log(46500/45000))

    def test_spread_and_surge(self):
        from insights import check_demand,surge_review
        self.assertEqual(check_demand(.04,45000,84,0,0,None,0),.04)
        self.assertEqual(check_demand(.04,45000,84,0,0,.1,.25),.04)
        self.assertLess(check_demand(.02,45000,84,0,-.01,.01,0),.02)
        self.assertLess(check_demand(.1,45000,84,0,.01,.01,0),.1)
        self.assertEqual(check_demand(.249,200000,84,0,.05,.01,-.5),.25)
        result=surge_review([(0,.09,-.02),(.15,.01,.12),(.04,-.01,.10)])
        self.assertEqual(result['wrong'],[1,0])
        self.assertEqual(result['flat'],[1,0])
        self.assertEqual(result['hits'],[0,1])

    def test_sparse_turn(self):
        from insights import steady_turn, tightening_turn
        def test(x,k,s,r):
            return steady_turn(x,45000,100,.01,s,r,0,[0,50,60,1,2,k],0)
        self.assertAlmostEqual(test(.001,60,-.01,-.02),0)
        self.assertAlmostEqual(test(-.0025,20,-.003,.007),-.0025*.35)
        self.assertAlmostEqual(test(-.0025,80,-.003,.007),-.0025)
        self.assertEqual(test(.02,10,0,None),.02)
        up=tightening_turn(0,45000,100,0,0,.5,[.01,50,60,10,0,10])
        self.assertTrue(0<up<.01)
    def test_annual_confirmation_limits(self):
        from insights import balance_forecast
        def run(v=.03,n=4,shift=.75,fast=0,price=6000,band=84):
            return balance_forecast(v,price,band,.03,-.01,0,shift,[fast,220,80,21,21,45],0,.02,0,n)
        self.assertEqual(run(n=1),.03)
        self.assertEqual(run(v=-.02),-.02)
        self.assertEqual(run(price=75000),.03)
        self.assertEqual(run(fast=.04),.03)
        self.assertEqual(run(band=0),.03)
        self.assertGreater(run(),.03)
        self.assertLessEqual(run(),.09)
        self.assertLess(run(shift=0),.03)
        self.assertEqual(run(shift=0,v=.05),.05)
        self.assertEqual(run(v=.24),.25)

    def test_market_confirmation(self):
        from insights import market_confirmation
        def signal(flow,up=24,down=4,shift=0,drift=0,price=11000,sale=-.01,rent=.015):
            return market_confirmation(0,price,84,sale,rent,shift,[0,100,flow,up,down,45],drift)
        self.assertGreater(signal(100),0)
        self.assertEqual(signal(200),0)
        self.assertEqual(signal(100,up=4),0)
        self.assertEqual(signal(100,rent=None),0)
        self.assertLess(signal(50,up=2,down=25,rent=-.01),0)
        self.assertGreater(signal(40,shift=.75),signal(40,shift=.75,drift=.08))
        self.assertLess(signal(40,shift=.75,price=90000),0)
        self.assertEqual(signal(40,shift=.25),0)

    def test_origin_calibration(self):
        from insights import hike_exposure, demand_evidence
        self.assertEqual(hike_exposure(.03,70000,84,.02,.01,0,0,.01),.03)
        self.assertAlmostEqual(hike_exposure(0,70000,84,.02,.01,.75,0,.01),-.05)
        self.assertAlmostEqual(hike_exposure(.03,70000,84,-.03,.01,.75,0,.01),.03)
        self.assertGreater(hike_exposure(.03,12000,84,.02,.01,.75,0,.01),.03)
        base=[.01,700,800,50,55,120]
        self.assertEqual(demand_evidence(.02,30000,84,0,None,0,base,0),.02)
        self.assertEqual(demand_evidence(.02,30000,84,0,.01,.75,base,0),.02)
        self.assertLess(demand_evidence(.02,30000,84,0,.01,0,base,0),.02)
        self.assertEqual(demand_evidence(.249,200000,84,.01,.02,0,base,.03),.25)
    def test_tightening_demand(self):
        from insights import tightening_demand as check
        steady=[.01,20,20,0,0,0]
        self.assertEqual(check(.03,45000,100,.01,.01,.75,steady),.03)
        self.assertEqual(check(.03,45000,100,.01,None,.75,steady),.03)
        self.assertLess(check(.03,45000,100,.01,.02,.75,[-.04,60,20]),.02)
        self.assertGreater(check(.03,45000,100,.01,0,.75,[.05,20,60]),.04)
        self.assertEqual(check(.24,45000,100,.01,0,.75,[.1,20,200]),.25)

    def test_volume_window(self):
        past=[(1,100),(3,110),(4,120),(6,130)]
        trades=past+[(7,900),(9,50)]
        sample=trend([(3,84,trades)],6)[0]
        # Future trades must not affect either the monthly close or participation.
        self.assertEqual(sample,trend([(3,84,past)],6)[0])
        volumes=Counter(t for t,_ in trades)
        volumes[5]+=1
        self.assertEqual(activity(sample,volumes,6,.015),[.015,2,3,1,0,1])
        self.assertEqual(pulse([0,0,0,0,0,0],0,0),(1,0))
        self.assertGreater(pulse([.02,100,145,12,4,19],.01,.01)[1],pulse([.02,100,85,12,4,19],.01,.01)[1])

    def test_rebound_and_tightening(self):
        self.assertEqual(refine(.1,1,.01,0,(0,0),last=0),.1)
        self.assertAlmostEqual(refine(.1,1,.08,.75,(0,.9),recent=.05),.095)
        self.assertAlmostEqual(refine(.1,1,.01,.25,(0,0),drift=.06),.115)
        self.assertAlmostEqual(refine(.1,1,.01,.25,(0,0),drift=-.06),.1)
        self.assertEqual(refine(.24,1,.01,0,(0,.05)),.25)
        s=surge_review([(.1,.07,.1),(.01,0,.2),(.08,.01,.01)])
        self.assertEqual(s['hits'],[1,1])
        self.assertEqual(s['flags'],[1,2])
        self.assertEqual(s['errors'][0],2)

    def test_new_records(self):
        d=read('catalog')
        data=json.loads(stages.FILE.with_name('additional-stages.json').read_text('utf8'))
        self.assertEqual({k:len(v['rows']) for k,v in data.items()},{'인천':23,'대구':56,'전남광주':9,'울산':2})
        places={tuple(p[:2]) for p in d['places'].values()}
        self.assertEqual(sum(len(row[2]) for src in data.values() for row in src['rows']),273)
        for prov,src in data.items():
            for city,name,events in src['rows']:
                self.assertIn((prov,city),places)
                self.assertTrue(events and events[-1][0]<=src['asof'])

    def test_tightening(self):
        # Weak moves after a single hike, a rate shock, capped inputs and
        # no double application to non-rising short and long forecasts.
        for j in range(3):
            self.assertEqual(stabilize(.1,j,.01,.25,.02,.03),.1)
            self.assertAlmostEqual(stabilize(.1,j,.01,1,.02,.03),[.034,.012,-.01][j])
            self.assertEqual(stabilize(.1,j,.01,3,.02,.03),stabilize(.1,j,.01,1.5,.02,.03))
        for j in (0,2):self.assertEqual(stabilize(-.1,j,.04,0,.02,.03),-.1)
        self.assertLess(stabilize(.1,1,.01,0,.001,.02),.1)

    def test_project_milestones(self):
        data=json.loads(stages.FILE.read_text('utf8'))
        rows=[r for key in ('gg','jb') for r in data[key]['rows']]+list(data['seoul'].values())
        self.assertEqual(len(rows),234)
        self.assertEqual(sum(len(row[1] if len(row)==3 and isinstance(row[1],list) else row[2]) for row in rows),1097)
        sample='class="foldings-li "> 조합설립인가 2022- 03- 08 [(변경)인가신청] 2022- 04- 08 [(변경)인가]'
        self.assertEqual(stages.seoul(sample),[['2022-04-08',2]])
        self.assertIn(['2026-07-02',3],data['seoul']['11680-100002017'][1])

    def test_cached_notice(self):
        gg=json.loads(stages.FILE.read_text('utf8'))['gg']
        with TemporaryDirectory() as root,patch.object(stages,'CACHED',Path(root)/'gg.json'),patch.object(stages.portal,'get',return_value=b'not a board'):
            past=dict(gg,checked='2020-01-01')
            self.assertEqual(stages.update_gg(past),gg|{'checked':'2020-01-01'})

    def test_hold_period(self):
        regime=json.loads(m.BASE.with_name('regime.json').read_text('utf8'))
        for h in ('6','12','24'):
            self.assertEqual(len(regime['rising'][h]['cuts']),12)
            self.assertTrue(sum('202108'<=k<='202305' for k in regime['rising'][h]['cuts'])==8)
            self.assertEqual(len(regime['rising'][h]['monthlyCuts']),23)
        self.assertEqual(regime['rising']['12']['recent'][0],68128)

    def test_releases(self):
        base=json.loads(m.BASE.read_text('utf8'))
        self.assertEqual(m.rate_at(base['rates'],202606),2.5)
        self.assertEqual(m.rate_at(base['rates'],202607),2.75)
        self.assertIsNone(m.rate_at(base['rates'],201401))
        with self.assertRaises(ValueError):m.rates('<html/>')
        with self.assertRaises(ValueError):m.projects(b'empty')
        rows,other=m.district_projects(read('catalog'),base)
        archived={tuple(x) for group in other.values() for x in group}
        self.assertEqual(sum(map(len,rows.values()))+len(archived),len(base['rows']))
        self.assertTrue(any('은마' in x[0] for x in rows['11680']))

    def test_ambiguous(self):
        project=[['은마아파트','조합설립인가','재건축(공동주택)',5893]]
        a=[None,None,None,'은마','대치동']
        self.assertEqual(m.project_links([(3,a)],project),{'3':[0]})
        self.assertEqual(m.project_links([(3,a),(8,a)],project),{})
        self.assertEqual(m.project_links([(3,a)],[['은마','단계','재개발',200]]),{})

    def test_safe_fallback(self):
        base=json.loads(m.BASE.read_text('utf8'))
        with TemporaryDirectory() as root,patch.object(m,'CACHE',Path(root)/'macro.json'),patch.object(m.portal,'get',side_effect=OSError):
            m.CACHE.write_text('{','utf8')
            self.assertEqual(m.refresh(),base)
            self.assertEqual(json.loads(m.CACHE.read_text('utf8')),base)

if __name__=='__main__':unittest.main()
