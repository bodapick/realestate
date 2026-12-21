"""Compact, reusable public statistics, kept separate from the daily transaction feed."""
import datetime as dt
import gzip
import json
import os
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
BASE = HERE / 'baseline'
CACHE = HERE.parent / '.public-inputs'
TITLES = ['매매지수', '전세지수']
LABELS = {'weekly': '주간 가격지수', 'unsold': '미분양 통계', 'parks': '도시공원'}

def current(name):
    return CACHE / (name + '.json.gz')

def pack(folder, name, data):
    folder.mkdir(exist_ok=True, parents=True)
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    tmp = folder / (name + '.tmp')
    tmp.write_bytes(gzip.compress(raw, mtime=0, compresslevel=6))
    tmp.replace(folder / (name + '.json.gz'))

def read(path):
    return json.loads(gzip.decompress(path.read_bytes()))

def compact_weekly(file):
    book = load_workbook(file, read_only=True, data_only=True)
    result = {}
    try:
        for title in TITLES:
            sheet = list(book[title].values)
            dates = [[r[0].date().isoformat(), *r[1:]] for r in sheet
                     if isinstance(r[0], dt.datetime) and r[1]]
            dates.sort(key=lambda r: r[0])
            if len(dates)<210 or len(sheet[1])!=249:
                raise ValueError('Unexpected weekly dataset')
            result[title] = [[str(x or '') for x in row] for row in sheet[:3]] + dates[-230:]
    finally:
        book.close()
    if result[TITLES[0]][-1][0] != result[TITLES[1]][-1][0]:
        raise ValueError('Weekly series have different dates')
    return result

def weekly_rows(file):
    data = read(Path(file)) if str(file).endswith('.gz') else compact_weekly(file)
    for rows in data.values():
        for row in rows[3:]:
            row[0] = dt.datetime.fromisoformat(row[0])
    return data

def update(name, fetch, reused):
    """Keep the previous verified series if a portal does not respond."""
    cached = current(name)
    old = cached if cached.exists() else BASE / cached.name
    try:
        payload = fetch()
        if name == 'weekly' and payload[TITLES[0]][-1][0] < read(old)[TITLES[0]][-1][0]:
            raise ValueError('Index went backwards')
        if name == 'unsold' and payload[0] < read(old)[0]:
            raise ValueError('Reporting period went backwards')
    except Exception as exc:
        payload = read(old)
        reused.append(LABELS[name])
        print(f'::warning::Reusing {name} following {type(exc).__name__}', flush=True)
    pack(CACHE, name, payload)

def note_reuse(reused):
    from current import read as read_data, write
    data = read_data('catalog')
    data['reused'] = reused
    write('catalog', 'initCatalog', data)
    summary = os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        with open(summary, 'a', encoding='utf8') as out:
            print('### 보다 공개자료 갱신', file=out)
            print('- 실거래 집계 기준', data.get('feed', {}).get('asof', data['built']), file=out)
            print('- 주간지수 기준', data['dates'][-1], file=out)
            print('- 이전 자료 사용', ', '.join(reused) or '없음', file=out)
