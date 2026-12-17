# Serve dist/ on :8771. Team workflow on the three-sheet set with the mock platform.
import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1440,'height':900}, accept_downloads=True)
        pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append('ERR: '+str(e)[:300]))
        await pg.add_init_script(path='test/mock.js')
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(800)
        await pg.set_input_files('input[type=file]', 'test/three-sheet-set.pdf')
        await pg.wait_for_selector('.savechip', timeout=30000)
        print('rail:', (await pg.inner_text('.rail')).replace('\n',' '))
        # project details
        await pg.locator('.title-btn').click()
        await pg.get_by_label('Project name').fill('Lopez ADU')
        await pg.get_by_label('Project address').fill('410 Elm St, San José, CA')
        await pg.get_by_label('Plans prepared by').fill('A. Designer, Lic. C-12345')
        await pg.get_by_role('button', name='Save').click(); await pg.wait_for_timeout(400)
        print('title:', await pg.inner_text('.rtitle'))
        # keyboard: j to first item, add note, assign, f to fix
        await pg.keyboard.press('j'); await pg.wait_for_timeout(500)
        await pg.get_by_label('Add a note').fill('Swap to a casement; ordered from supplier.')
        await pg.get_by_role('button', name='Add', exact=True).click(); await pg.wait_for_timeout(300)
        await pg.get_by_label('Assigned to').hover(); await pg.wait_for_timeout(300)
        await pg.get_by_label('Assigned to').select_option('u_reno'); await pg.wait_for_timeout(300)
        await pg.locator('body').click(position={'x':5,'y':300}); await pg.keyboard.press('j'); await pg.keyboard.press('k'); await pg.keyboard.press('f'); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/tmp/team.png')
        d = json.loads(await pg.evaluate('JSON.stringify([...window.__mock.docs.values()][0])'))
        print('saved:', d['name'], d.get('project'), d.get('notes'), d.get('assignees'), d['statuses'])
        await pg.keyboard.press(']'); await pg.wait_for_timeout(600)
        print('sheet now:', await pg.inner_text('.sheet-tag'))
        await pg.keyboard.press('?'); await pg.wait_for_timeout(300); print('help:', await pg.locator('.keys').count()); await pg.keyboard.press('Escape')
        await pg.get_by_role('button', name='Export report').first.click(); await pg.wait_for_timeout(3000)
        # The export is a PDF (rendered pages with an invisible text layer); see e2e_report_text.py; the HTML report is the fallback when PDF rendering fails
        dl = json.loads(await pg.evaluate('JSON.stringify({ name: window.__mock.lastDownload.filename, size: window.__mock.lastDownload.data.size ?? window.__mock.lastDownload.data.length, pdf: window.__mock.lastDownload.data instanceof Blob })'))
        print('report:', dl['name'], 'pdf' if dl['pdf'] else 'html', dl['size'] > 20000)
        await pg.get_by_role('button', name='Back to reviews').click(); await pg.wait_for_timeout(800)
        print('list:', (await pg.inner_text('.page')).replace('\n',' | ')[:300])
        print('\n'.join(errs)); await b.close()
asyncio.run(main())
