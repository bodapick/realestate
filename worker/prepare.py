"""Build a closed list of public stops for the edge service. No secrets here."""
import csv,json,sys,re
from pathlib import Path
base=Path(__file__).resolve().parent
sys.path.insert(0,str(base.parent/'tools'))
from current import read
stops=read('stops')
with open(sys.argv[1],encoding='cp949') as fp:
    table=list(csv.DictReader(fp))
assert len(table)==len(stops)
rows=[]
for s,r in zip(stops,table):
    node,city=r['정류장번호'],r['도시코드']
    assert s[3]==node and re.fullmatch('[A-Za-z0-9_-]{3,30}',node) and city.isdigit()
    rows.append(city+':'+node)
assert len(set(rows))==len(rows)
parts=[' '.join(rows[i:i+256]) for i in range(0,len(rows),256)]
(base/'stops.mjs').write_text('export default '+json.dumps(parts,separators=(',\n',':'))+';\n',encoding='utf8')
print(len(rows),'public stops')
