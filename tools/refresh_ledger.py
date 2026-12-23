"""Check the public HUB monthly table once. No per-home requests or credentials."""
import gzip
from http.cookiejar import CookieJar
import json
import os
from pathlib import Path
import re
import tempfile
import urllib.parse
import urllib.request as http
from urllib.error import HTTPError,URLError
from http.client import IncompleteRead
from ledger_index import CACHE, compile_units, load_ledger, read, validate
from ledger_reduce import read_zip, reduce

HOST='https://www.hub.go.kr'
LIST=HOST+'/portal/opn/lps/idx-lgcpt-pvsn-srvc-list.do?opnLgcptTaskSeCd=03'

def listing(source):
    item=re.search(r"fnDownloadPop\('03','0306','(OPN\d+)'\)",source)
    month=re.search(r'전유공용면적\s*\((\d{4})년\s*(\d{1,2})월\)',source)
    if not item or not month or not 1<=int(month[2])<=12:
        raise ValueError('Could not verify the HUB publication')
    return month[1]+month[2].zfill(2),item[1]

def download(op,source,item,dest):
    token=re.search(r'name="_csrf" value="([^"]+)"',source)[1]
    def post(path,fields,ajax=False):
        headers={'Referer':LIST,'Origin':HOST}
        if ajax:
            headers.update({'X-CSRF-TOKEN':token,'X-Requested-With':'XMLHttpRequest',
                            'Accept':'application/json, text/javascript, */*; q=0.01'})
        else:fields['_csrf']=token
        return op.open(http.Request(HOST+path,urllib.parse.urlencode(fields).encode(),headers),timeout=130)
    # Public file form, purpose 1 = website development.
    with post('/portal/opn/lps/idx-srvc-hstry-insert.do',
              dict(opnLgcptTaskSeCd='03',opnTaskCd='0306',opnPrcusePrpsCd='1'),True) as r:
        body=r.read(1024**2)
        if body.strip():json.loads(body)
    with post('/cmm/fms/fileOpnDown.do',dict(srvrFileNm=item)) as response,dest.open('wb') as f:
        while block:=response.read(1024**2):
            if not f.tell() and block[:2]!=b'PK':raise ValueError('Not a ZIP')
            f.write(block)
            if f.tell()>6_000_000_000:raise ValueError('Archive too large')

def notice(op):
    # A second runner can retry an unavailable listing. Never retry the
    # history form, archive, or an invalid publication on this path.
    try:
        with op.open(LIST,timeout=20) as response:
            return response.read(4*1024**2).decode()
    except (URLError,TimeoutError,ConnectionError,IncompleteRead) as e:
        if isinstance(e,HTTPError) and e.code not in (408,500,502,503,504):raise
        if not os.getenv('GITHUB_OUTPUT') or os.getenv('BODA_NOTICE_RETRY')!='1':raise
        print('::warning::HUB publication list unavailable. Retrying on a separate runner.')
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:print('retry=1',file=f)
        return None

def main():
    ref=json.loads(Path('site/unit-data.js').read_text('utf8').split('=',1)[1].strip().rstrip(';'))[1]
    previous,old=load_ledger(ref)
    op=http.build_opener(http.HTTPCookieProcessor(CookieJar()))
    op.addheaders=[('User-Agent','Mozilla/5.0 (compatible; BodaData/1.0)')]
    source=notice(op)
    if source is None:return
    month,item=listing(source)
    print('HUB area publication',month,'current',previous,flush=True)
    if month<=previous:return
    CACHE.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE.parent) as folder:
        archive=Path(folder)/'public.zip'
        grouped=Path(folder)/'areas.gz'
        download(op,source,item,archive)
        reduce(read_zip(archive),grouped)
        units=compile_units(grouped,read('catalog'))
        validate(month,units,ref)
        if len(units)<len(old)*.9 or sum(map(len,units.values()))<sum(map(len,old.values()))*.9:
            raise ValueError('Ledger coverage dropped')
        candidate=Path(folder)/'snapshot.gz'
        candidate.write_bytes(gzip.compress(json.dumps([month,units],separators=(',',':')).encode(),mtime=0))
        candidate.replace(CACHE)
    if os.getenv('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:print('updated=1',file=f)

if __name__=='__main__':main()
