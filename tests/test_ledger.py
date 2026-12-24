"""Tiny synthetic public ledger, including duplicate titles and unit variants."""
import gzip,os,sys,unittest,zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
import ledger_index as reg
from ledger_reduce import reduce,read_zip
from refresh_ledger import listing,notice
from unittest.mock import Mock

class Areas(unittest.TestCase):
    home=['12345',0,'12345-99','푸른','푸른동','3-2']
    addr='서울특별시 가상구 푸른동 3-2번지'
    def test_use_and_limits(self):
        parts=['20','0','벽체','4.5500','20','0','계단실,ELEV.홀','10.0100',
               '10','0','계단','20','20','1','관리사무소','4','40','0','주차장','60']
        self.assertEqual(reg.derive(595600,parts),741200)
        self.assertIsNone(reg.derive(595600,parts[:4]))
        for label in ('미상','주차장·계단','피난안전구역·계단실'):
            self.assertIsNone(reg.derive(595600,parts+['20','0',label,'1']))
    def test_shared_labels_and_bounds(self):
        self.assertEqual(reg.category('20','0','피난안전구역'),0)
        self.assertEqual(reg.category('20','0','EPS/AV실'),1)
        self.assertEqual(reg.category('20','1','외부계단'),0)
        self.assertEqual(reg.category('20','0','아파트 지하층 계단실'),0)
        self.assertIsNone(reg.derive(595600,['20','0','외벽체','8']))
        self.assertTrue(reg.range_supported(595600,{731000:19,739000:1},20))
        self.assertTrue(reg.range_supported(595600,{731000:8,739000:2},10))
        self.assertFalse(reg.range_supported(595600,{731000:18,739000:1,None:1},20))
        self.assertFalse(reg.range_supported(595600,{731000:30,742000:1},31))
    def test_legacy_elevator_and_service_rooms(self):
        for label in ('계단실 EL', '계단,복도,에레베이타'):
            parts=['20','0',label,'13','20','0','가스저장실','3','20','1','옥외계단실','5']
            self.assertEqual(reg.derive(600000,parts),730000)
        for key in ('열교환실', '보일러실','입주자회의실'):
            self.assertEqual(reg.category('20','0',key),0)
            self.assertIsNone(reg.derive(600000,parts+['20','0','계단실·'+key,'3']))
        for label in ('EL','미분류','계단실EL벽체발코니','열교환실·복도'):
            self.assertEqual(reg.category('20','0',label),-1)

    def test_distinct_lot(self):
        lots=reg.addresses({'names':[self.home,['12345',0,'12345-88','바다','푸른동','3-2']]})
        def check(name,lot='0002'):
            return reg.match(lots,self.addr,name,'12345','0003',lot)
        self.assertIsNone(check('푸른마을'))
        self.assertIsNone(check('푸른','0000'))
        self.assertEqual(check('푸른'),'12345-99')
    def test_shared_and_rounding(self):
        homes=[['12345',0,'12345-'+str(i),'푸른마을'+str(i)+'단지','푸른동','3-2'] for i in [1,2]]
        lots=reg.addresses({'names':homes})
        self.assertIsNone(reg.match(lots,self.addr,'푸른마을','12345','0003','0002'))
        self.assertIsNone(reg.resolve_lot(lots,self.addr,'다른마을','12345','0003','0002'))
        with TemporaryDirectory() as tmp:
            file=Path(tmp)/'sample.gz'
            def put(n,size):
                with gzip.open(file,'at',encoding='utf8') as f:
                    f.write(str(n)+'|'+self.addr+'|푸른마을|12345|00200|0003|0002|59.56|20|0|계단|'+str(size)+'\n')
            put(20,14)
            self.assertEqual(set(reg.compile_units(file,{'names':homes})),{'12345-1','12345-2'})
            put(1,14.3)
            self.assertEqual(reg.compile_units(file,{'names':homes}),{})
            self.assertEqual(reg.compile_units(file,{'names':[self.home]})['12345-99'],[[59.56,73.56,21,73.86]])
            put(1,14.6)
            self.assertEqual(reg.compile_units(file,{'names':[self.home]}),{})
    def test_grouped(self):
        def line(pk,typ,size):
            f=['']*39
            f[0:13]=[str(pk),'2','','4','',self.addr,'','푸른','12345','00200','0','0003','0002']
            f[23],f[26],f[28],f[34],f[36],f[37]='20',typ,'0','02001','계단실',str(size)
            return '|'.join(f).encode()+b'\r\n'
        data=[line(i,'2',14) for i in range(10)]
        data+=[line(i,'1',59.56 if i<6 else 59.57) for i in reversed(range(10))]
        data.append(line(0,'1',59.56))
        with TemporaryDirectory() as folder:
            z=Path(folder)/'sample.zip'
            with zipfile.ZipFile(z,'w') as src:src.writestr('mart_djy_06.txt',b''.join(data))
            out=z.with_suffix('.gz')
            reduce(read_zip(z),out)
            db={'names':[self.home]}
            result=reg.compile_units(out,db)
            self.assertEqual(result,{'12345-99':[[59.56,73.56,5]]})
            with gzip.open(out,'at',encoding='utf8') as f:
                f.write('5|'+self.addr+'|푸른|12345|00200|0003|0002|59.56|20|0|복도|12\n')
            self.assertEqual(reg.compile_units(out,db),{'12345-99':[[59.56,71.56,10,73.56]]})
            with gzip.open(out,'at',encoding='utf8') as f:
                f.write('5|'+self.addr+'|푸른|12345|00200|0003|0002|59.56|20|0|복도|28\n')
            self.assertEqual(reg.compile_units(out,db),{})
    def test_range(self):
        units={'12345-99':[[59.56,71.56,10,73.56]]}
        self.assertFalse(reg.trusted(units,{'12345-99':[[59.56,71.56]]}))
        self.assertEqual(reg.trusted(units,{'12345-99':[[59.56,71.56],[59.56,73.56]]}),units)
        self.assertEqual(reg.category('40','0','지하계단실'),0)
        self.assertEqual(reg.category('40','0','지하계단실,지상복도'),-1)
    def test_notice_retry(self):
        from contextlib import redirect_stdout
        from io import StringIO
        op=Mock()
        op.open.side_effect=TimeoutError()
        with TemporaryDirectory() as loc:
            path=Path(loc)/'output'
            with patch.dict(os.environ,{'GITHUB_OUTPUT':str(path),'BODA_NOTICE_RETRY':'1'}):
                # Assert the simulated warning without sending an annotation
                # to GitHub Actions on every successful Pages build.
                with redirect_stdout(StringIO()) as output:
                    self.assertIsNone(notice(op))
                self.assertIn('::warning::HUB',output.getvalue())
                self.assertEqual(path.read_text().strip(),'retry=1')
                os.environ['BODA_NOTICE_RETRY']=''
                with self.assertRaises(TimeoutError):notice(op)
        self.assertEqual(op.open.call_count,2)
    def test_sources(self):
        units={'12345-99':[[59.56,73.56,5]]}
        self.assertFalse(reg.trusted(units,{'12345-99':[[59.56,77]]}))
        packs={k:{'rows':[[0,59,59.56],[0,59,59.5601]]} for k in ('fitSale','fitRent')}
        reg.attach(packs,[self.home],units)
        for p in packs.values():self.assertEqual(p['gross'],[735600,0])
        self.assertEqual(listing("전유공용면적 (2026년 9월) fnDownloadPop('03','0306','OPN012')"),('202609','OPN012'))
        with self.assertRaises(ValueError):listing('전유공용면적 (2026년 9월)')
        with self.assertRaises(ValueError):reg.validate('202611',units,{})
        with TemporaryDirectory() as loc,patch.object(reg,'CACHE',Path(loc)/'broken'),patch.object(reg,'validate',return_value=('202611',units)):
            reg.CACHE.write_bytes(b'bad')
            self.assertEqual(reg.load_ledger({}),('202611',units))

if __name__=='__main__':unittest.main()
