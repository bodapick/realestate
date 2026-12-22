"""Offline regression tests for release selection and safe fallback."""
from pathlib import Path
import csv
import datetime as dt
import io
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools'))
import sync_public as sync
import portal_files as portal
from metro import overlay
from rail import norm, seconds


class PublicTests(unittest.TestCase):
    def test_notice_date(self):
        self.assertEqual(sync.kric_date('<td>2032-03-30</td><th>수정일</th>\n<td >2025-10-12</td>'),'2025-10-12')

    def test_release_and_history(self):
        page=b"<title>Business_20260930 | D</title>fn_fileDataDown('15083033', 'uddi:a-b', '','1','1')"
        history=b'<a data-public-pk="uddi:c-d" data-public-detail-sn="2">Business_20260630</a>'
        with patch.object(portal,'get',side_effect=[page,history]):
            item=portal.latest(portal.SEMAS)
            self.assertEqual(item.day,'2026-09-30')
            self.assertEqual(portal.previous(item).day,'2026-06-30')

    def test_keep_snapshot_without_downloading(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(sync,'CACHE',Path(tmp)), \
                patch.object(sync.current,'read',return_value={'period':'202609'}), \
                patch.object(sync,'TODAY',dt.date(2026,12,22)), \
                patch.object(portal,'latest',return_value=portal.Release(portal.SEMAS,'a','2026-09-30')), \
                patch.object(portal,'download') as download,patch.object(sync,'install_stores') as install:
            sync.update_stores()
            download.assert_not_called()
            install.assert_not_called()

    def test_broken_quarter_keeps_cached_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(sync,'CACHE',Path(tmp)), \
                patch.object(sync.current,'read',return_value={'period':'202606'}), \
                patch.object(sync,'TODAY',dt.date(2027,2,1)), \
                patch.object(portal,'latest',return_value=portal.Release(portal.SEMAS,'b','2026-12-31')), \
                patch.object(portal,'previous',return_value=portal.Release(portal.SEMAS,'a','2026-09-30')), \
                patch.object(sync,'log_error'),patch.object(portal,'download',side_effect=TimeoutError()), \
                patch.object(sync,'validate_stores',return_value={'period':'202609'}), \
                patch.object(sync,'install_stores') as install:
            folder=Path(tmp)/'snapshot'
            folder.mkdir()
            key='2026-09-30-0123456789abcdef'
            sync.cache_entry(Path(tmp)/'semas',folder,key)
            sync.update_stores()
            install.assert_called_once_with(Path(tmp)/'semas'/key,{'period':'202609'})

    def test_metro_midnight_and_direction(self):
        out=io.StringIO()
        w=csv.writer(out)
        w.writerow('고유번호 호선 역사코드 역사명 주중주말 방향 급행여부 열차코드 열차도착시간 열차출발시간 출발역 도착역'.split())
        for code,station,arr,dep in [(1,'도착','24:03:00',''),(2,'출발','','23:59:00'),(3,'통과','00:00:00','24:01:00')]:
            w.writerow([code,1,code,station,'DAY','UP',1,'K1',arr,dep,'출발','도착'])
        net={'stops':[['출발역',3700000,12700000],['도착역',3701000,12701000]]}
        groups={('서울1호선 급행','2026-01-01',(0,1)):{((10,10),(20,20))}}
        overlay(net,groups,out.getvalue().encode('cp949'),'2026-09-01',norm,seconds)
        self.assertEqual(groups[('서울1호선 급행','2026-09-01',(0,1))],{((86340,86340),(86580,86580))})
        self.assertEqual(len(groups),1)

if __name__=='__main__':
    unittest.main()
