import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append('ERR: '+str(e)[:300]))
        pg.on('console', lambda m: errs.append('CONSOLE '+m.type+': '+m.text[:200]) if m.type=='error' else None)
        await pg.add_init_script(path='/home/claude/gp2/test/mock.js')
        await pg.goto('http://localhost:8770/index.html'); await pg.wait_for_timeout(1200)
        print('home saved section:', await pg.locator('.saved').count())
        await pg.set_input_files('input[type=file]', '/home/claude/gp2/app/public/samples/synthetic-test-plan.pdf')
        await pg.wait_for_selector('.savechip', timeout=15000)
        print('chip:', await pg.inner_text('.savechip'))
        # mark bedroom 2 fixed, dismiss title block
        await pg.get_by_text('Bedroom 2 is smaller').click(); await pg.wait_for_timeout(400)
        await pg.get_by_role('button', name='Mark fixed').click(); await pg.wait_for_timeout(900)
        await pg.get_by_text('Preparer’s name').click(); await pg.wait_for_timeout(300)
        await pg.get_by_role('button', name='Not an issue').click(); await pg.wait_for_timeout(1200)
        # Claude
        await pg.get_by_role('button', name='Ask Claude').click(); await pg.wait_for_timeout(2500)
        print('sample:', await pg.evaluate('JSON.stringify(window.__mock.lastSample.images)'))
        print('ai card:', await pg.locator('.ai-tag').count())
        await pg.screenshot(path='/home/claude/gp2/s9_ai.png')
        # share
        await pg.get_by_role('button', name='Share with team').click(); await pg.wait_for_timeout(1500)
        print('chip2:', await pg.inner_text('.savechip'))
        print('db:', await pg.evaluate('JSON.stringify([...window.__mock.docs.keys()])'), 'writes', await pg.evaluate('window.__mock.writes'))
        d = json.loads(await pg.evaluate('JSON.stringify([...window.__mock.docs.values()][0])'))
        print('statuses', d['statuses'], 'open', d.get('open'), 'total', d.get('total'), 'ai pages', list(d.get('ai',{}).keys()))
        # revised set
        await pg.set_input_files('.rbar input[type=file]', '/tmp/revised-set.pdf'); await pg.wait_for_timeout(5000)
        await pg.screenshot(path='/home/claude/gp2/s9_round.png')
        t = await pg.inner_text('aside'); print('ROUND:', t[:900].replace('\n',' | '))
        await pg.get_by_text('What the revision cleared').click(); await pg.wait_for_timeout(300)
        print('cleared list:', (await pg.inner_text('.rounds')).replace('\n',' | '))
        # home list then reopen
        await pg.get_by_role('button', name='Back to home').click(); await pg.wait_for_timeout(1000)
        print('LIST:', (await pg.inner_text('.saved')).replace('\n',' | '))
        await pg.screenshot(path='/home/claude/gp2/s9_home.png')
        await pg.locator('.saved-open').first.click(); await pg.wait_for_timeout(5000)
        print('REOPEN chip:', await pg.inner_text('.savechip'))
        t = await pg.inner_text('aside'); print('REOPEN:', t[:400].replace('\n',' | '))
        print('\n'.join(errs[:20])); await b.close()
asyncio.run(main())
