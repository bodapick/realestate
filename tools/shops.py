"""Build geographic shards from the SEMAS national commercial dataset 15083033."""
import csv, io, zipfile, sys, re, hashlib, base64, gzip, json, tempfile
from collections import Counter, defaultdict
from pathlib import Path
from current import write, DATA

# category indices 0..6 match the original commercial map.
TYPES=['카페','편의점','마트·식품','약국','의원','병원','학원','음식점','빵·디저트','주점','운동','반려동물','세탁','미용','스터디카페']
MEALS=['한식','중식','일식','양식','아시아','분식','치킨','피자·버거','기타']
def category(major,mid,small):
    if major=='음식':
        if small=='카페':return 0
        if small in ('빵/도넛','아이스크림/빙수','떡/한과'):return 8
        if mid=='주점':return 9
        if small=='구내식당':return None
        return 7
    if small=='편의점':return 1
    if small in ('슈퍼마켓','백화점','대형 종합 소매업') or (mid=='식료품 소매' and small not in ('가축 사료 소매업','건강보조식품 소매업')):return 2
    if small=='약국':return 3
    if mid=='의원':return 4
    if mid=='병원':return 5
    if small in ('요가/필라테스 학원','태권도/무술학원') or mid=='스포츠 서비스':return 10
    if major=='교육' and '학원' in small:return 6
    if small=='동물병원' or mid=='애완동물·용품 소매':return 11
    if mid=='세탁':return 12
    if mid=='이용·미용':return 13
    if small=='독서실/스터디 카페':return 14

def subtype(mid,small):
    if mid in MEALS[:3]:return MEALS.index(mid)
    if mid=='서양식':return 3
    if '아시아' in mid:return 4
    if small=='김밥/만두/분식':return 5
    if small=='치킨':return 6
    if small in ('피자','버거','토스트/샌드위치/샐러드'):return 7
    return 8

def run(source):
    counts=Counter()
    meals=Counter()
    labels={}
    pieces={}
    with tempfile.TemporaryDirectory() as temp, zipfile.ZipFile(source) as z:
        files=[f for f in z.namelist() if f.endswith('.csv')]
        assert len(files)>=16 and sum(f.file_size for f in z.infolist())<4500000000
        periods=set()
        outputs={}
        for file in files:
            periods.add(re.search(r'(20\d{4})\.csv$',file)[1])
            with z.open(file) as stream:
                rows=csv.reader(io.TextIOWrapper(stream,encoding='utf-8-sig'))
                header=next(rows)
                assert header[8]=='상권업종소분류명' and header[-2:]==['경도','위도']
                for r in rows:
                    if not r:continue
                    mid,small=r[6].strip(),r[8].strip()
                    cat=category(r[4].strip(),mid,small)
                    if cat is None:continue
                    name=r[1].strip()
                    if not name or '*' in name:continue
                    branch=r[2].strip()
                    if branch and branch not in name and '*' not in branch:name+=' '+branch
                    try:y,x=[round(float(n)*100000) for n in (r[-1],r[-2])]
                    except ValueError:continue
                    if not (3300000<y<3900000 and 12400000<x<13200000):continue
                    key=f'{y//40000}-{x//40000}'
                    if key not in outputs: outputs[key]=open(Path(temp)/key,'w',encoding='utf8',newline='')
                    label=labels.setdefault(small,len(labels))
                    sub=subtype(mid,small) if cat==7 else -1
                    if cat==7:meals[sub]+=1
                    addr=r[31].strip()
                    if addr.startswith(r[12]+' '):addr=addr[len(r[12])+1:]
                    addr=addr.split(',')[0]
                    row=[y,x,cat,name[:72],sub,label,addr[:72]]
                    outputs[key].write(json.dumps(row,ensure_ascii=False,separators=(',',':'))+'\n')
                    counts[cat]+=1
        for f in outputs.values():f.close()
        assert len(periods)==1 and counts[7]>300000 and min(counts.values())>500 and len(counts)==len(TYPES)
        output=DATA/'shops'
        output.mkdir(exist_ok=True)
        for key in sorted(outputs):
            cells=defaultdict(list)
            with (Path(temp)/key).open(encoding='utf8') as infile:
                for line in infile:
                    y,x,*r=json.loads(line)
                    cells[f'{y//2000}/{x//2000}'].append([y%2000,x%2000,*r])
            for cell in cells.values():cell.sort()
            write('shops/'+key,"loadStoreTile.bind(null,'"+key+"')",cells)
            p=output/(key+'.js')
            pieces[key]=hashlib.sha256(p.read_bytes()).hexdigest()[:16]
        write('stores','loadStores',dict(count=sum(counts.values()),counts=[counts[i] for i in range(len(TYPES))],types=TYPES,labels=list(labels),meals=MEALS,period=periods.pop(),tiles=pieces))
    print('Total',sum(counts.values()),'tiles',len(pieces),'food',dict(zip(MEALS,[meals[i] for i in range(9)])),flush=True)
    print(dict(zip(TYPES,[counts[i] for i in range(len(TYPES))])))
if __name__=='__main__':run(sys.argv[1])
