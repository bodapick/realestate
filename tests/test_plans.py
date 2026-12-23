"""Test the API field mapping and a partial update without network access."""
import json,sys,unittest,tempfile,gzip
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
import unit_index as plans

class SupplyTests(unittest.TestCase):
    def setUp(self):
        self.h=dict(HOUSE_MANAGE_NO=1,PBLANC_NO='2',HOUSE_NM='초록마을아파트(1차)',
                    RCRIT_PBLANC_DE='20261101',HSSPLY_ADRES='경기도 화성시 진안동 300')
        self.row=dict(HOUSE_MANAGE_NO='1',PBLANC_NO=2,HOUSE_TY='084.1000A ',SUPLY_AR='111.8230')
        self.db={'places':{'41595':['경기','화성시 병점구']},'names':[['41595',0,'41595-1','초록마을아파트','진안동','300',2026]]}

    def test_identity(self):
        bad=[dict(self.row,**v) for v in [dict(SUPLY_AR=300),dict(SUPLY_AR='NaN'),dict(HOUSE_TY='84타입'),dict(PBLANC_NO=9),dict(HOUSE_MANAGE_NO=2)]]
        batch={'APT':([self.h],[self.row,self.row,*bad])}
        _,specific,src=plans.build(self.db,batch)
        self.assertEqual(src['APT'],[1,'2026-11-01',1])
        self.assertEqual(specific['41595-1'],[(84.1,111.823)])
        self.db['names'].append(self.db['names'][0])
        self.assertNotIn('41595-1',plans.build(self.db,batch)[1])

    def test_alias_needs_precise_evidence(self):
        self.db['names'][0][3]='초록빛마을아파트'
        home=dict(self.h,HOUSE_NM='화성 초록빛마을 아파트')
        batch={'APT':([home],[self.row])}
        def found(n):
            return '41595-1' in plans.build(self.db,batch,{'41595-1':{plans.unit_key(n)}})[1]
        self.assertTrue(found(84.1))
        self.assertFalse(found(84.1001))
        home['HSSPLY_ADRES']='경상남도 화성시 진안동 300'
        self.assertFalse(found(84.1))
        home['HSSPLY_ADRES']='경기도 화성시 진안동300'
        self.assertTrue(found(84.1))
        home['HOUSE_NM']='화성 초록빛마을아파트2차'
        self.assertFalse(found(84.1))

    def test_renamed_needs_lot_two_types_and_unique_result(self):
        h=dict(self.h,HOUSE_NM='다른이름아파트')
        row=dict(self.row,HOUSE_TY='059.9001',SUPLY_AR='82.5')
        batch={'APT':([h],[self.row,row])}
        areas={'41595-1':{841000,599001}}
        def found():return '41595-1' in plans.build(self.db,batch,areas)[1]
        self.assertTrue(found())
        h['HSSPLY_ADRES']+='-1'
        self.assertFalse(found())
        h.update(HSSPLY_ADRES=self.h['HSSPLY_ADRES'])
        self.db['names'].append(self.db['names'][0])
        self.assertFalse(found())

    def test_partial_name_requires_two_sizes(self):
        h=dict(self.h,HOUSE_NM='초록마을캐슬')
        row=dict(self.row,HOUSE_TY='059.9001',SUPLY_AR='82.5')
        self.db['names'][0][3]='동탄초록마을센트럴'
        batch={'APT':([h],[self.row,row])}
        for keys,matched in [({841000},False),({841000,599001},True)]:
            self.assertEqual('41595-1' in plans.build(self.db,batch,{'41595-1':keys})[1],matched)

    def test_private_rental_contract_area_excluded(self):
        row=dict(self.row,EXCLUSE_AR='59.7512',CNTRCT_AR=95,SUPLY_AR=78.71)
        group='PblPvtRent'
        self.assertIn(group,plans.GROUPS)
        self.assertNotIn('OPT',plans.GROUPS)
        def find(item,key):
            result=plans.build(self.db,{group:([self.h],[item])},{'41595-1':{key}})
            return result[1].get('41595-1')
        self.assertEqual(find(row,597512),[(59.7512,78.71)])
        self.assertIsNone(find(row,597513))
        self.assertIsNone(find(dict(row,SUPLY_AR=None),597512))
        self.assertIsNone(find(dict(row,EXCLUSE_AR=''),841000))

    def test_preserve_groups(self):
        old=json.loads(gzip.decompress(plans.SEED.read_bytes()))
        fresh=json.loads(json.dumps(old['APT']))
        fresh[2]['APT'][1]='2026-12-01'
        self.assertFalse(plans.sufficient('APT',old['APT'],fresh))
        with tempfile.TemporaryDirectory() as td:
            cache=Path(td)/'cache.json'
            output=Path(td)/'units.js'
            with patch.object(plans,'read',return_value={}),patch.object(plans,'build',return_value=fresh):
                plans.sync({'APT':([],[])},cache,output)
                first=output.read_bytes()
                self.assertIn(b'2026-12-01',first)
                self.assertIn(b'Remndr',first)
                plans.sync({},cache,output)
                self.assertEqual(first,output.read_bytes())
                self.assertFalse(plans.sufficient('APT',[{}, {}, {}],fresh))
        self.assertEqual(old['APT'][1]['41590-47'],plans.KNOWN['41590-47'])

if __name__=='__main__':unittest.main(buffer=True)
