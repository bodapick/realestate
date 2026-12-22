"""Reproduce upstream counts without logging credentials, URLs, or response bodies."""
import datetime as dt,os,time
import sources as src
from current import read
def run():
    if not os.environ.get('MOLIT_KEY'):raise RuntimeError('Missing secret')
    src.deadline=time.monotonic()+180
    records=read('linked')['home']['rows']
    now=src.today
    for group in src.GROUPS:
        latest=max((r for r in records.values() if r['group']==group),key=lambda r:r['head'][2])
        def test(name,params,tail='Detail'):
            r=src.query(src.BASE+group+'LttotPblanc'+tail,dict({'page':1,'perPage':10},**params))
            if not r:return print(group,name,'unavailable')
            print(group,name,'total, matched, returned:',r.get('totalCount'),r.get('matchCount'),len(r.get('data') or []),flush=True)
            time.sleep(.3)
        test('default',{})
        test('large',{'perPage':500,'cond[RCRIT_PBLANC_DE::GTE]':'2000-01-01'})
        test('recent',{'returnType':'JSON','cond[RCRIT_PBLANC_DE::GTE]':str(now-dt.timedelta(days=120)),'cond[RCRIT_PBLANC_DE::LTE]':str(now)})
        test('knownID',{'cond[HOUSE_MANAGE_NO::EQ]':latest['id']})
        test('models',{},'Mdl')
if __name__=='__main__':run()
