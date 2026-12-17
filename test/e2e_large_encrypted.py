import os
# Build the fixture first: qpdf public/samples/synthetic-test-plan.pdf --add-attachment <any 26 MB file> -- /tmp/big-set.pdf
# Serve dist/ on :8771, then run this.
import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append('ERR: '+str(e)[:300]))
        await pg.add_init_script(path='test/mock.js')
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(1000)
        await pg.set_input_files('input[type=file]', '/tmp/big-set.pdf')
        await pg.wait_for_selector('.savechip', timeout=60000)
        d = json.loads(await pg.evaluate('JSON.stringify([...window.__mock.docs.values()][0])'))
        f = d['rounds'][0]['file']; print('parts', len(f['parts']), 'size', f['size'], 'type', f['type'], 'assetId' in d['rounds'][0])
        print('blob types', await pg.evaluate('JSON.stringify([...window.__mock.blobs.values()].map(b=>b.type+":"+b.size))'))
        print('looks encrypted', await pg.evaluate('[...window.__mock.blobs.values()][0].slice(0,40).text()'))
        await pg.get_by_role('button', name='Back to reviews').click(); await pg.wait_for_timeout(800)
        # The app shell lists saved reviews as rows on the dashboard (.rows) or reviews table (.td-main)
        await pg.locator('ul.rows button, button.td-main').first.click(); await pg.wait_for_selector('.savechip', timeout=60000)
        print('reopened:', (await pg.inner_text('.verdict-h')))
        print('\n'.join(errs)); await b.close()
        assert f['size'] == os.path.getsize('/tmp/big-set.pdf') and len(f['parts']) == 3, 'large file was not split into encrypted parts'
        assert not errs, 'page errors'
asyncio.run(main())
