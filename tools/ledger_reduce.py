"""Reduce the public HUB mart_djy_06 ledger. No unit numbers or record IDs in output.
Usage: python tools/ledger_reduce.py mart.zip grouped.csv.gz
Disk partitions keep all rows for a registry key together, even if out of order.
"""
from itertools import chain
from collections import Counter
from contextlib import ExitStack
from pathlib import Path
import gzip,sys,tempfile,zipfile,zlib

def read_zip(path):
    with zipfile.ZipFile(path) as z:
        files=[e for e in z.infolist() if e.filename.lower().endswith('mart_djy_06.txt')]
        if len(files)!=1:raise ValueError('Expected one national floor area table')
        with z.open(files[0]) as f:
            while buf:=f.read(8*1024**2):yield buf

def partition(chunks,folder,parts=96):
    paths=[folder/str(i) for i in range(parts)]
    tail=b''
    n=bad=0
    with ExitStack() as stack:
        streams=[stack.enter_context(path.open('wb',buffering=262144)) for path in paths]
        for buf in chain(chunks,(b'\n',)):
            rows=(tail+buf).split(b'\n')
            tail=rows.pop()
            for line in rows:
                if not line:continue
                n+=1
                fields=line.split(b'|')
                if len(fields)!=39:
                    bad+=1
                    continue
                if fields[1]!=b'2' or fields[3]!=b'4' or not fields[0]:continue
                key=fields[8]+b'/'+fields[0]
                if fields[26]==b'1':
                    if fields[34]!=b'02001' or fields[28]!=b'0' or fields[23]==b'10' or fields[10]!=b'0':
                        value=b'!'
                    else:
                        value=b'|'.join((b'N',fields[5],fields[7],fields[8],fields[9],fields[11],fields[12],fields[37]))
                elif fields[26]==b'2':
                    # Retain above-ground and all-floor use labels. Exclude basement levels.
                    if fields[23]==b'10':continue
                    value=b'|'.join((b'C',fields[23],fields[28],fields[36],fields[37]))
                else:value=b'!'
                streams[zlib.crc32(key)%parts].write(key+b'|'+value+b'\n')
    if tail.strip():raise ValueError('Incomplete final record')
    if n<1 or bad>n*.0001:raise ValueError(('Invalid table',n,bad))
    print('Registry rows',n,'invalid',bad,flush=True)
    return paths

def group(paths,dest):
    counts=Counter()
    for j,path in enumerate(paths):
        data={}
        with path.open('rb') as f:
            for line in f:
                key,_,row=line[:-1].partition(b'|')
                if row==b'!':
                    data[key]=None
                    continue
                entry=data.get(key)
                if entry is None:
                    if key in data:continue
                    entry=data[key]=[None,[]]
                if row.startswith(b'N|'):
                    if entry[0] is not None:data[key]=None
                    else:entry[0]=row[2:]
                else:entry[1].append(row[2:])
        for item in data.values():
            if not item or not item[0] or not item[1]:continue
            counts[item[0]+b'|'+b'|'.join(sorted(item[1]))]+=1
        if j%10==0:print('Reduced',j+1,len(counts),flush=True)
    with gzip.open(dest,'wb',compresslevel=4) as f:
        for key,count in sorted(counts.items()):
            f.write(str(count).encode()+b'|'+key+b'\n')
    print('Area combinations',len(counts),'apartments',sum(counts.values()),flush=True)

def reduce(chunks,dest):
    with tempfile.TemporaryDirectory(dir=Path(dest).parent) as folder:
        group(partition(chunks,Path(folder)),dest)
if __name__=='__main__':reduce(read_zip(sys.argv[1]),sys.argv[2])
