import asyncio, sys
from playwright.async_api import async_playwright
BASE='file:///home/claude/tw/test/mock.html?'
cases=[]
for th in ['glass','youtube','ytmusic','light']:
    for sz in ['large','card','normal','small','mini','drop','round']:
        cases.append((f'{th}-{sz}', f'theme={th}&size={sz}'))
    cases.append((f'{th}-normal-list', f'theme={th}&size=normal&list=1'))
extra=[('search','theme=glass&view=search'),('search-light','theme=light&view=search'),('searchhome','theme=ytmusic&view=searchhome'),
 ('addpl','theme=youtube&view=addpl'),('lyrics','theme=glass&view=lyrics'),('chords','theme=ytmusic&view=chords'),('about','theme=light&view=about'),
 ('account','theme=youtube&view=account&auth=0&autherr=Google%20bloque%C3%B3%20el%20inicio%20de%20sesi%C3%B3n.'),('cookies','theme=glass&view=cookies'),
 ('nothing','theme=glass&state=nothing'),('nothing-light','theme=light&state=nothing&auth=0'),('video-normal','theme=glass&video=1'),('video-large','theme=ytmusic&size=large&video=1'),
 ('video-full','theme=youtube&video=1&full=1'),('ad','theme=youtube&ad=1&toast=Agregado%20a%20%C2%ABPara%20manejar%C2%BB'),('large-light-list','theme=light&size=large&list=1')]
cases+=extra
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        errs=[]
        for name,q in cases:
            pg=await b.new_page(viewport={'width':1280 if 'full' in name else 520,'height':720 if 'full' in name else 900})
            pg.on('pageerror', lambda e, n=name: errs.append(f'{n}: {e}'))
            await pg.goto(BASE+q); await pg.wait_for_timeout(700)
            el = await pg.query_selector('#root')
            if 'full' in name: await pg.screenshot(path=f'shots/{name}.png')
            else: await el.screenshot(path=f'shots/{name}.png')
            if name.startswith('video'): print(name, await pg.evaluate('JSON.stringify(window.__rect)'))
            await pg.close()
        await b.close()
        print('errors:', errs)
asyncio.run(main())
