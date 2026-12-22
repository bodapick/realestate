"""Rebuild the static data from a snapshot of public inputs. No source code from the snapshot is run."""
import time, datetime, json, os, re, subprocess, sys, tempfile, urllib.request, zipfile
from pathlib import Path
from auxiliary import CACHE, compact_weekly, current, note_reuse, update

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
    headers={'User-Agent':'Boda-Data-Refresh/1.0'}
    if url.startswith(REB):
        headers['Referer']=REB+'selectBulletinPage.do?bbsCd=RPT&seq=3140'
    req = urllib.request.Request(url, headers=headers)
    if url.startswith('https://api.github.com/repos/') and os.environ.get('GH_READ_TOKEN'):
        req.add_unredirected_header('Authorization','Bearer '+os.environ['GH_READ_TOKEN'])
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
def weekly_data(folder):
    weekly=folder/'weekly.xlsx'
    info=get(REB+'selectBulletin.do?bbsCd=RPT&seq=3140')['data']
    seq=next(int(e['fileSeq']) for e in info['files'] if e['fileExt']=='xlsx' and '주간아파트가격동향' in e['viewFileNm'])
    print('R-ONE',info['userDttm'],seq,flush=True)
    get(REB+'downloadAttachFile.do?bbsCd=RPT&seq=3140&fileSeq='+str(seq),weekly)
    return compact_weekly(weekly)
def refresh(folder):
    reused=[]
    source=folder/'source.zip'
    sha=get('https://api.github.com/repos/'+REPO+'/commits/main')['sha']
    if not re.fullmatch('[0-9a-f]{40}',sha):raise ValueError('Unknown revision')
    print('MOLIT inputs',sha,flush=True)
    get('https://codeload.github.com/'+REPO+'/zip/'+sha,source)
    update('weekly',lambda: weekly_data(folder),reused)
    weekly=current('weekly')
    raw=source
    day=None
    if os.environ.get('MOLIT_KEY','').strip():
        from molit import supplement,MolitUnavailable
        enriched=folder/'official.zip'
        try:
            supplement(source,enriched,include_current=True)
            source=day=enriched
        except MolitUnavailable as exc:
            print(f'::warning::{exc}. Using public transaction sources for this run.',flush=True)
    if day is None:
        daily='gerald0704/apt-data'
        revision=get('https://api.github.com/repos/'+daily+'/commits/main')['sha']
        if not re.fullmatch('[0-9a-f]{40}',revision):raise ValueError('Unknown provisional data revision')
        day=folder/'daily.zip'
        get('https://codeload.github.com/'+daily+'/zip/'+revision,day)
    from public_inputs import publish
    publish(folder,reused)
    subprocess.run([sys.executable,str(SCRIPT/'prepare.py'),str(source),str(weekly)],check=True)
    import market_inputs
    market_inputs.refresh()
    subprocess.run([sys.executable,str(SCRIPT/'insights.py'),str(weekly),str(market_inputs.CACHE)],check=True)
    # Update stores, duplicate candidates, parcel evidence and history together.
    # Atlas then recomputes all location scores against that same quarter.
    from sync_public import update_stores
    update_stores()
    subprocess.run([sys.executable,str(SCRIPT/'atlas.py'),str(raw)],check=True)
    for script,args in [('value',[]),('context',[raw,CACHE]),('current',[day])]:
        subprocess.run([sys.executable,str(SCRIPT/(script+'.py')),*map(str,args)],check=True)
    subprocess.run([sys.executable,str(SCRIPT/'market.py'),'--cached'],check=True)
    note_reuse(reused)
    subprocess.run([sys.executable,str(SCRIPT/'verify.py')],check=True)
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        refresh(Path(folder))
