"""Rebuild the static data from a snapshot of public inputs. No source code from the snapshot is run."""
import time, datetime, json, os, re, subprocess, sys, tempfile, urllib.request, zipfile
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent
REB = 'https://www.reb.or.kr/r-one/portal/bbs/rpt/'
REPO = 'sdgunno1/youngkkeulNoNo'
def get(url,dest=None):
    for attempt in range(3):
        try:
            return download(url,dest)
        except (OSError,ValueError,zipfile.BadZipFile):
            if attempt==2:raise
            time.sleep(8*(attempt+1))
def download(url, dest=None):
    req = urllib.request.Request(url, headers={'User-Agent': 'Boda-Data-Refresh/1.0'})
    with urllib.request.urlopen(req, timeout=160) as source:
        if dest is None:
            return json.loads(source.read(2_000_000))
        with dest.open('wb') as out:
            size=0
            while chunk:=source.read(1_048_576):
                size+=len(chunk)
                if size>350_000_000:raise ValueError('Unexpected download size')
                out.write(chunk)
    if not zipfile.is_zipfile(dest):raise ValueError('Invalid zip or xlsx')
    with zipfile.ZipFile(dest) as z:
        if sum(row.file_size for row in z.infolist())>2_500_000_000:raise ValueError('Archive too large')
def refresh(folder):
    source,weekly=folder/'source.zip',folder/'weekly.xlsx'
    sha=get('https://api.github.com/repos/'+REPO+'/commits/main')['sha']
    if not re.fullmatch('[0-9a-f]{40}',sha):raise ValueError('Unknown revision')
    info=get(REB+'selectBulletin.do?bbsCd=RPT&seq=3140')['data']
    seq=next(int(e['fileSeq']) for e in info['files'] if e['fileExt']=='xlsx' and '주간아파트가격동향' in e['viewFileNm'])
    print('MOLIT inputs',sha,'R-ONE',info['userDttm'],seq,flush=True)
    get('https://codeload.github.com/'+REPO+'/zip/'+sha,source)
    get(REB+'downloadAttachFile.do?bbsCd=RPT&seq=3140&fileSeq='+str(seq),weekly)
    raw=source
    if os.environ.get('MOLIT_KEY','').strip():
        day='api'
        from molit import supplement
        enriched=folder/'official.zip'
        supplement(source,enriched)
        source=enriched
    else:
        daily='gerald0704/apt-data'
        revision=get('https://api.github.com/repos/'+daily+'/commits/main')['sha']
        if not re.fullmatch('[0-9a-f]{40}',revision):raise ValueError('Unknown provisional data revision')
        day=folder/'daily.zip'
        get('https://codeload.github.com/'+daily+'/zip/'+revision,day)
    from public_inputs import publish
    publish(folder)
    subprocess.run([sys.executable,str(SCRIPT/'prepare.py'),str(source),str(weekly)],check=True)
    subprocess.run([sys.executable,str(SCRIPT/'insights.py'),str(weekly)],check=True)
    for script,args in [('value',[]),('shops',[raw]),('context',[raw,folder]),('current',[day]),('verify',[])]:
        subprocess.run([sys.executable,str(SCRIPT/(script+'.py')),*map(str,args)],check=True)
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        refresh(Path(folder))
