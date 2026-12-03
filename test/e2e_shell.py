# Serve dist/ on :8771. App shell: dashboard, reviews, assigned, team, settings, with the mock platform.
import asyncio, json, time
from playwright.async_api import async_playwright
NOW = int(time.time()*1000)
TEAMMATE_REVIEW = {
  'name': 'Chen addition', 'jurisdiction': 'City of San José, CA', 'projectKind': 'addition', 'createdAt': NOW-86400000*2, 'updatedAt': NOW-3600000,
  'createdBy': 'u_maya', 'scope': 'team', 'statuses': {}, 'comments': '',
  'project': {'address': '88 Willow Ave, San José, CA'},
  'assignees': {'r314': 'u_reno'},
  'notes': {'r314': [{'text': 'Electrical sheet is still with the engineer.', 'at': NOW-1800000, 'by': 'u_maya'}]},
  'rounds': [{'n': 1, 'at': NOW-86400000*2, 'fileName': 'chen.pdf', 'fileKind': 'pdf', 'open': 3,
              'items': {'r314': ['Smoke alarm locations are not shown', 'major'], 'r304-1-Bedroom 3': ['Bedroom 3 is smaller than a habitable room may be', 'critical'], 'titleblock': ['Preparer’s name, signature and date are missing', 'minor']}}],
  'open': 3, 'total': 3, 'counts': {'critical': 1, 'major': 1, 'minor': 1},
}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append('ERR: '+str(e)[:300]))
        await pg.add_init_script(path='test/mock.js')
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(1500)
        print('start:', (await pg.inner_text('.page-h')).replace('\n',' | '))
        await pg.screenshot(path='/tmp/sh_empty.png')
        await pg.evaluate("d => window.claude.use('db').then(db => db.doc('reviews/rev-chen').set(d))", TEAMMATE_REVIEW)
        # create own review via New review
        await pg.locator('.shell input[type=file]').set_input_files('test/three-sheet-set.pdf')
        await pg.wait_for_selector('.savechip', timeout=30000); await pg.wait_for_timeout(1000)
        await pg.get_by_role('button', name='Back to reviews').click(); await pg.wait_for_timeout(1000)
        print('dash:', (await pg.inner_text('.page')).replace('\n',' | ')[:900])
        await pg.screenshot(path='/tmp/sh_dash.png')
        for r in ['Reviews','Assigned to me','Team','Settings']:
            await pg.locator('.side nav button', has_text=r).click(); await pg.wait_for_timeout(700)
            await pg.screenshot(path=f"/tmp/sh_{r.split()[0].lower()}.png")
            print(r+':', (await pg.inner_text('.page')).replace('\n',' | ')[:400])
        await pg.get_by_label('Firm or company name').fill('Lopez Design Studio'); await pg.get_by_label('License number').fill('C-12345')
        await pg.get_by_role('button', name='Save settings').click(); await pg.wait_for_timeout(500)
        print('settings doc:', await pg.evaluate("JSON.stringify(window.__mock.docs.get('data/users/u_reno/settings'))"))
        await pg.locator('.side nav button', has_text='Reviews').click(); await pg.wait_for_timeout(400)
        await pg.get_by_label('Search reviews').fill('willow'); await pg.wait_for_timeout(300)
        print('search willow rows:', await pg.locator('.tr:not(.th)').count())
        m = await b.new_page(viewport={'width':390,'height':844}, is_mobile=True)
        await m.add_init_script(path='test/mock.js'); await m.goto('http://localhost:8771/index.html#/dashboard'); await m.wait_for_timeout(1200)
        await m.screenshot(path='/tmp/sh_m.png')
        await m.get_by_label('Menu').click(); await m.wait_for_timeout(400); await m.screenshot(path='/tmp/sh_m_menu.png')
        print('\n'.join(errs)); await b.close()
asyncio.run(main())
