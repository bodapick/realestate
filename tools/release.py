"""Build the Pages artifact with URLs tied to each file's contents."""
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]

def build(src, out):
    shutil.copytree(src, out)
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
    for key in ('footIndex','network'):
        shards[key] = version('data/'+key+'.js')
    shards['history'] = version('data/history.js')
    shards['stops'] = version('data/stops.js')
    shards['stores'] = version('data/stores.js')
    header = '<script>window.bodaVersions='+json.dumps(shards, separators=(',',':'))+'</script>'
    page = page.replace('</head>',header+'\n</head>')
    index.write_text(page, encoding='utf-8')

if __name__ == '__main__':
    build(ROOT / 'site', ROOT / 'dist')
