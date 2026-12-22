"""Offline source, date boundary and apartment identity checks."""
import json,sys,unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
import market_inputs as m
from current import read

class EconomyTests(unittest.TestCase):
    def test_releases(self):
        base=json.loads(m.BASE.read_text('utf8'))
        self.assertEqual(m.rate_at(base['rates'],202606),2.5)
        self.assertEqual(m.rate_at(base['rates'],202607),2.75)
        self.assertIsNone(m.rate_at(base['rates'],201901))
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
