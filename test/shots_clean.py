import asyncio
from playwright.async_api import async_playwright
BASE='file:///home/claude/tw/test/mock.html?clean=1&'
cases={}
for th in ['glass','youtube','ytmusic','light']:
    for sz in ['large','card','normal','small','mini','drop','round']: cases[f'{th}-{sz}']=f'theme={th}&size={sz}'
    cases[f'{th}-normal-list']=f'theme={th}&size=normal&list=1'
cases.update({'search':'theme=glass&view=search','searchhome':'theme=ytmusic&view=searchhome','addpl':'theme=youtube&view=addpl',
 'lyrics':'theme=glass&view=lyrics','chords':'theme=ytmusic&view=chords','about':'theme=light&view=about','cookies':'theme=youtube&view=cookies',
 'nothing':'theme=glass&state=nothing','large-light-list':'theme=light&size=large&list=1'})
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for name,q in cases.items():
            pg=await b.new_page(viewport={'width':520,'height':900},device_scale_factor=2)
            await pg.goto(BASE+q); await pg.wait_for_timeout(600)
            await (await pg.query_selector('#root')).screenshot(path=f'clean/{name}.png',omit_background=True)
            await pg.close()
        await b.close()
asyncio.run(main())
