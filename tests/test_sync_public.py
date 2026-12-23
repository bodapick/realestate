"""Offline regression tests for release selection and safe fallback."""
from pathlib import Path
import csv
import datetime as dt
import io
import sys
import tempfile
import unittest
from unittest.mock import patch, MagicMock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools'))
import sync_public as sync
import portal_files as portal
from metro import overlay
from rail import norm, seconds


class PublicTests(unittest.TestCase):
    def setUp(self):
        # Synthetic dates must never replace a real notice in a local build.
        guard=patch.dict(sync.os.environ,{'BODA_NOTICE_DIR':''})
        guard.start()
        self.addCleanup(guard.stop)

    def test_temporary_failure_then_success(self):
        response=MagicMock()
        response.__enter__.return_value=response
        response.geturl.return_value=portal.page(portal.METRO)
        response.read.return_value=b'ok'
        with patch.object(portal,'urlopen',side_effect=[portal.URLError(TimeoutError()),response]) as fetch, \
             patch.object(portal.time,'sleep') as pause:
            self.assertEqual(portal.get(portal.page(portal.METRO)),b'ok')
            self.assertEqual(fetch.call_count,2)
            pause.assert_called_once_with(1)

    def test_retry_budget(self):
        url=portal.page(portal.SEMAS)
        for exc,n in [(TimeoutError(),3),(portal.HTTPError(url,404,'missing',{},None),1),
                      (portal.HTTPError(url,503,'busy',{},None),3),
                      (portal.HTTPError(url,429,'busy',{'Retry-After':'120'},None),1)]:
            with patch.object(portal,'urlopen',side_effect=exc) as fetch,patch.object(portal.time,'sleep'):
                with self.assertRaises(type(exc)):portal.get(url)
                self.assertEqual(fetch.call_count,n)
        with patch.object(portal,'urlopen',side_effect=TimeoutError()) as fetch:
            with self.assertRaises(TimeoutError):portal.get(url,limit=650_000_000)
            fetch.assert_called_once()

    def test_publish_checks_actual_period(self):
        from release import notice_status
        with tempfile.TemporaryDirectory() as tmp,patch.dict(sync.os.environ,{'BODA_NOTICE_DIR':tmp}), \
             patch.object(sync,'TODAY',dt.date(2026,12,23)),patch.object(portal,'latest',side_effect=[
             portal.Release(portal.SEMAS,'a','2026-09-30'),TimeoutError()]),patch.object(portal,'previous') as previous:
            with patch.object(sync,'log_error') as warning:
                sync.check_sources()
                warning.assert_called_once()
                self.assertIsInstance(warning.call_args.args[1],TimeoutError)
            previous.assert_not_called()
            self.assertEqual(notice_status('202609','2026-09-01'),{'shops':'2026-12-23','seoul':'unknown'})
            self.assertEqual(notice_status('202606','2026-09-01')['shops'],'pending')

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
    unittest.main(buffer=True)
