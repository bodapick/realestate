"""Build the Pages artifact with URLs tied to each file's contents."""
import base64
import gzip
import hashlib
import math
from collections import defaultdict
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]

def bus_cells(out):
    """One local download covers a 3 km radius, including cell boundaries."""
    source = (out / 'data/stops.js').read_text('utf-8').split("'")[-2]
    stops = json.loads(gzip.decompress(base64.b64decode(source)))
    cells = defaultdict(list)
    for index, (name, y, x, node) in enumerate(stops):
        for a in range(math.floor((y-.028)*4), math.floor((y+.028)*4)+1):
            for b in range(math.floor((x-.036)*4), math.floor((x+.036)*4)+1):
                cells[f'{a}-{b}'].append([name, y, x, node, index])
    folder = out / 'data' / 'bus'
    folder.mkdir(exist_ok=True)
    names = {}
    for k, rows in cells.items():
        raw = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
        blob = base64.b64encode(gzip.compress(raw, compresslevel=6, mtime=0)).decode()
        stem = hashlib.sha256(k.encode()+b':'+raw).hexdigest()[:16]
        (folder / (stem+'.js')).write_bytes(f"arrivalCell('{k}','{blob}');".encode())
        names[k] = stem
    return names

def split_lines(out):
    # Keep bus routes out of the initial ApplyHome download.
    linked = out / 'data/linked.js'
    feed = json.loads(gzip.decompress(base64.b64decode(linked.read_text('utf-8').split("'")[-2])))
    directory = feed.pop('tago', {}) or {}
    feed['lineCounts'] = [sum(len(city[2]) for city in directory.get('cities', {}).values()),
                          len(directory.get('paths', {}))]
    def pack(path, callback, data):
        raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
        blob = base64.b64encode(gzip.compress(raw, compresslevel=6, mtime=0)).decode()
        path.write_text(f"{callback}('{blob}');\n", encoding='utf-8')
    pack(linked, 'initLinked', feed)
    pack(out / 'data/busLines.js', 'initBusLines', directory)

def build(src, out):
    shutil.copytree(src, out)
    split_lines(out)
    def version(name):
        return hashlib.sha256((out / name).read_bytes()).hexdigest()[:16]
    shards = {p.stem: version(p.relative_to(out)) for p in sorted((out / 'data').glob('?????.js'))
              if p.stem.isdigit()}
    if len(shards) < 250:
        raise ValueError('Missing data files')
    index = out / 'index.html'
    page = index.read_text('utf-8')
    page = re.sub(r'((?:src|href)=")([\w./-]+\.(?:css|js|svg))"',
                  lambda m: m[1]+m[2]+'?v='+version(m[2])+'"', page)
    for key in ('footIndex','network','busLines'):
        shards[key] = version('data/'+key+'.js')
    shards['history'] = version('data/history.js')
    shards['busCells'] = bus_cells(out)
    shards['stops'] = version('data/stops.js')
    shards['stores'] = version('data/stores.js')
    header = '<script>window.bodaVersions='+json.dumps(shards, separators=(',',':'))+'</script>'
    page = page.replace('</head>',header+'\n</head>')
    index.write_text(page, encoding='utf-8')

if __name__ == '__main__':
    build(ROOT / 'site', ROOT / 'dist')
