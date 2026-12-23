"""Public file releases (no credentials). Fetch a large attachment only on a changed release."""
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from http.client import IncompleteRead, RemoteDisconnected
import errno
import socket
import time
import hashlib
import json
import re

BASE = 'https://www.data.go.kr'
SEMAS = '15083033'
METRO = '15098251'
RENEWAL = '15160169'
JEONBUK = '15142017'

@dataclass(frozen=True)
class Release:
    dataset: str
    detail: str
    day: str

    @property
    def key(self):
        return self.day + '-' + hashlib.sha256(self.detail.encode()).hexdigest()[:16]

def problem(error):
    reason=getattr(error,'reason',error)
    return ('HTTP '+str(error.code) if isinstance(error,HTTPError) else
            type(reason).__name__ if isinstance(reason,Exception) else type(error).__name__)

def get(url, dest=None, *, limit=4_000_000, referer=None, form=None):
    # All endpoints here are read-only. Retry short notices only. A partial
    # national archive is discarded by the caller, never fetched in a loop.
    if dest is not None or limit>4_000_000:
        return request(url,dest,limit,referer,form,80)
    for attempt,delay in enumerate((1,3,None)):
        try:
            return request(url,None,limit,referer,form,12)
        except (HTTPError,URLError,ConnectionError,TimeoutError,IncompleteRead) as error:
            if delay is None:raise
            if isinstance(error,HTTPError):
                if error.code not in (408,429,500,502,503,504):raise
                wait=(error.headers or {}).get('Retry-After')
                if wait is not None:
                    if not wait.isdecimal() or int(wait)>10:raise
                    delay=max(delay,int(wait))
            else:
                reason=getattr(error,'reason',error)
                if not isinstance(reason,(TimeoutError,ConnectionError,socket.gaierror,IncompleteRead,RemoteDisconnected)) and (
                        getattr(reason,'errno',None) not in {errno.EHOSTUNREACH,errno.ENETUNREACH,errno.ETIMEDOUT}):
                    raise
            print('Public notice retry',attempt+1,problem(error),flush=True)
            time.sleep(delay)

def request(url,dest,limit,referer,form,timeout):
    headers = {'User-Agent': 'Mozilla/5.0 (compatible; BodaData/1.0)'}
    if referer:
        headers['Referer'] = referer
    if form:
        headers['X-Requested-With'] = 'XMLHttpRequest'
    req = Request(url, urlencode(form).encode() if form else None, headers)
    with urlopen(req, timeout=timeout) as response:
        if not response.geturl().startswith('https://'):
            raise ValueError('Unexpected download redirect')
        if dest is None:
            content = response.read(limit+1)
            if len(content) > limit:
                raise ValueError('Response too large')
            return content
        with Path(dest).open('wb') as out:
            while block := response.read(1024*1024):
                if out.tell()+len(block) > limit:
                    raise ValueError('File exceeds limit')
                out.write(block)

def page(dataset):
    if dataset not in (SEMAS, METRO, RENEWAL, JEONBUK):
        raise ValueError('Unknown dataset')
    return BASE+'/data/'+dataset+'/fileData.do'

def latest(dataset):
    source = get(page(dataset)).decode('utf8')
    title = re.search(r'<title>[^<]*?_(20\d{6})\s*(?:\||</title>)', source)
    detail = re.search(r"fn_fileDataDown\(\s*'"+dataset+r"',\s*'(uddi:[a-z0-9-]+)'", source, re.I)
    if not title or not detail:
        raise ValueError('Incomplete data.go.kr release entry '+dataset)
    return Release(dataset, detail[1], date.fromisoformat(title[1]).isoformat())

def post(item, action, **params):
    path = '/tcs/dss/'+action+'.do'
    return get(BASE+path, referer=page(item.dataset),form=dict(
        publicDataPk=item.dataset, publicDataDetailPk=item.detail, url=path, **params))

def previous(item):
    html = post(item, 'selectHistAndCsvData').decode('utf8')
    records = re.findall(r'data-public-pk="(uddi:[a-z0-9-]+)"[^>]*>[^<]*?_(20\d{6})', html, re.I)
    choices = [Release(item.dataset, key, date.fromisoformat(d).isoformat()) for key,d in records]
    return max((a for a in choices if a.day < item.day), key=lambda a:a.day)

def download(item, dest):
    response = json.loads(post(item, 'selectFileDataDownload', atchFileId='',fileDetailSn=1,publicDataTyCode='PR0051'))
    if response.get('status') is not True:
        raise ValueError('Attachment unavailable')
    params = {k:response[k] for k in ['atchFileId','fileDetailSn']}
    get(BASE+'/cmm/cmm/fileDownload.do?'+urlencode(params), dest, referer=page(item.dataset),
        limit=650_000_000 if item.dataset==SEMAS else 100_000_000)
