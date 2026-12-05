"""Full stack with billing on: the real server serves the backend-mode build; sign in by magic link; the first
plan set uses the free credit, the second is refused and the out-of-plan-checks bar shows.
Start it first:
  VITE_BACKEND=1 npx vite build --outDir /tmp/gp-dist-backend
  GP_DATA_DIR=/tmp/gp-fs-data GP_STATIC_DIR=/tmp/gp-dist-backend PORT=8790 GP_APP_URL=http://localhost:8790 \
  STRIPE_SECRET_KEY=sk_test_fake STRIPE_WEBHOOK_SECRET=whsec_fake STRIPE_PRICE_ID=price_fake GP_FREE_SETS=1 npx tsx server/index.ts
"""
import asyncio, json
from playwright.async_api import async_playwright
BASE = 'http://localhost:8790'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}); pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
        await pg.goto(BASE + '/'); await pg.wait_for_timeout(1500)
        signin_visible = await pg.locator('.signin').count()
        link = await pg.evaluate("fetch('/api/auth/email',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'owner@firm.test'})}).then(r=>r.json()).then(j=>j.devLink)")
        await pg.goto(link); await pg.wait_for_timeout(2500)
        bill0 = await pg.evaluate("fetch('/api/billing').then(r=>r.json())")
        for i in range(2):
            await pg.goto(BASE + '/'); await pg.wait_for_timeout(1500)
            await pg.set_input_files('input[type=file]', '/home/claude/golden-permit/public/samples/sample-plan-set.pdf')
            await pg.wait_for_selector('.fcard', timeout=60000); await pg.wait_for_timeout(3500)
            pay = await pg.locator('.paywall').count()
            print('upload', i + 1, '| paywall shown:', bool(pay))
        await pg.screenshot(path='/tmp/paywall.png')
        bill1 = await pg.evaluate("fetch('/api/billing').then(r=>r.json())")
        usage = await pg.evaluate("fetch('/api/usage').then(r=>r.json())")
        print('sign-in page shown first:', bool(signin_visible), '| billing before:', bill0, '| after:', bill1, '| usage:', usage, '| page errors:', errs)
        assert bill1['credits'] == 0 and pay and not errs
        await b.close()
asyncio.run(main())
