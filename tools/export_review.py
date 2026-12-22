"""Export the matched district diagnostic for a given release as UTF-8 CSV."""
import csv,sys
from current import read

def export(path):
    stats=read('stats')
    d=read('catalog')
    results=stats['eval']['12']
    prior=results['prior']
    after=results['remaining']
    with open(path,'w',encoding='utf-8-sig',newline='') as out:
        w=csv.writer(out)
        w.writerow(['완료월','전망','시도','시군구','보합 대비 판정(소수 둘째자리)','오차 증감','확인 건수',
                    '이전 중앙절대오차율(%)','변경 중앙절대오차율(%)','보합 중앙절대오차율(%)','변경 − 이전(%p)',
                    '이전 식이 보합보다 크게 틀린 건수','그중 방향 반대·실제 보합','그중 변화폭 과대 추정',
                    '방향 반대·실제 보합 비중(%)','확인 시점 수','변경 후 보합보다 오차가 작았던 시점 수'])
        for k in prior+[c for c in after if c not in prior]:
            row=stats['audit'][k]
            n,a,b,flat,opp,overshoot=row['comparison']['12']
            total=opp+overshoot
            status='보합 추월' if k not in after else '계속 미달' if k in prior else '신규 미달'
            w.writerow([stats['end'],'1년',*d['places'][k][:2],status,'감소' if b<a else '증가' if b>a else '같음',
                        n,a,b,flat,round(b-a,3),total,opp,overshoot,round(100*opp/total,2) if total else '',*row['by']['12'][5:]])

if __name__=='__main__':export(sys.argv[1])
