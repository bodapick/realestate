"""Make a single HTML file for local use. Public map tiles still need internet access."""
import re,json,sys,base64
from pathlib import Path
source=Path(__file__).resolve().parents[1]/'site'
html=(source/'index.html').read_text(encoding='utf-8')
html=html.replace('assets/boda.svg','data:image/svg+xml;base64,'+base64.b64encode((source/'assets'/'boda.svg').read_bytes()).decode())
def include_style(m):
    css=(source/m[1]).read_text(encoding='utf-8')
    return '<style>'+css+'</style>'
def include_script(m):
    file=m[1]
    js=(source/file).read_text(encoding='utf-8')
    js=re.sub(r'//# sourceMappingURL=.*','',js)
    if file=='app.js':
        loader="const s=document.createElement('script');s.src=dataFile(code);"
        assert loader in js
        js=js.replace(loader,"if(typeof shardData!=='undefined'){loadArea(code,shardData[code]);return promise}\n  "+loader)
        sidecars={k:(source/'data'/(k+'.js')).read_text('utf-8') for k in ('history','stops','stores')}
        js="const sidecars="+json.dumps(sidecars,separators=(',',':'))+";\n"+js.replace('function dataFile(code){','function dataFile(code){if(["network","footIndex"].includes(code)||code.startsWith("departures/")||code.startsWith("foot/"))return "https://bodapick.github.io/realestate/data/"+code+".js";if(sidecars[code])return URL.createObjectURL(new Blob([sidecars[code]],{type:"text/javascript"}));')
    if file=='commerce.js':
        js="const storesPacked='"+(source/'data'/'stores.js').read_text('utf-8').split("'")[-2]+"';\n"+js
        tiles={p.stem:p.read_text('utf-8').split("'")[-2] for p in sorted((source/'data'/'shops').glob('*.js'))}
        js='const storesEmbedded='+json.dumps(tiles,separators=(',',':'))+';\n'+js
    if file=='data/catalog.js':
        payload={p.stem:p.read_text('utf-8').split("'")[-2] for p in sorted((source/'data').glob('?????.js')) if p.stem.isdigit()}
        js='const shardData='+json.dumps(payload,separators=(',',':'))+';\n'+js
    return '<script>'+js.replace('</script','<\\/script')+'</script>'
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',include_style,html)
html=re.sub(r'<script src="([^"]+)"[^>]*></script>',include_script,html)
for license in (source/'assets').glob('*-LICENSE.txt'):
    html+='\n<!-- '+license.name+'\n'+license.read_text(encoding='utf-8').replace('--','—')+' -->'
Path(sys.argv[1]).write_text(html,encoding='utf-8')
