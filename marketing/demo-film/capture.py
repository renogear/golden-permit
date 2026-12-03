"""Film the real Golden Permit app with CDP screencast at 2x, one clip per beat.
Each clip: frames/<clip>/NNNNN.jpg + frames.json (timestamps) + events.json (named
moments with DOM boxes in CSS px of a 1600x900 viewport)."""
import asyncio, base64, json, os, time
from playwright.async_api import async_playwright

URL = 'http://localhost:8771/index.html'
OUT = '/home/claude/capture/frames'
W, H, DPR = 1600, 900, 2


class Rec:
    def __init__(self, page, name):
        self.page, self.name = page, name
        self.dir = f'{OUT}/{name}'
        os.makedirs(self.dir, exist_ok=True)
        self.frames, self.events, self.n = [], [], 0

    async def start(self):
        self.cdp = await self.page.context.new_cdp_session(self.page)
        self.cdp.on('Page.screencastFrame', self.on_frame)
        await self.cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 92, 'maxWidth': W * DPR, 'maxHeight': H * DPR, 'everyNthFrame': 1})
        self.t0 = time.time()
        await self.page.wait_for_timeout(300)

    def on_frame(self, p):
        self.n += 1
        fn = f'{self.n:05d}.jpg'
        with open(f'{self.dir}/{fn}', 'wb') as f:
            f.write(base64.b64decode(p['data']))
        self.frames.append([fn, p['metadata']['timestamp']])
        asyncio.ensure_future(self.cdp.send('Page.screencastFrameAck', {'sessionId': p['sessionId']}))

    async def mark(self, label, selector=None):
        box = None
        if selector:
            loc = self.page.locator(selector).first
            if await loc.count():
                box = await loc.bounding_box()
        self.events.append({'label': label, 't': time.time(), 'box': box})

    async def stop(self):
        await self.page.wait_for_timeout(200)
        await self.cdp.send('Page.stopScreencast')
        json.dump({'t0': self.t0, 'frames': self.frames, 'events': self.events}, open(f'{self.dir}/meta.json', 'w'), indent=1)
        print(self.name, len(self.frames), 'frames', [e['label'] for e in self.events])


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--force-color-profile=srgb'])
        ctx = await b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=DPR)
        pg = await ctx.new_page()
        await pg.add_init_script(path='/home/claude/capture/film-mock.js')
        await pg.goto(URL)
        await pg.wait_for_timeout(1500)

        # C1: dashboard -> upload -> processing -> review
        r = Rec(pg, 'c1_upload'); await r.start()
        await pg.wait_for_timeout(1200)
        await r.mark('button', '.page-actions .btn-primary')
        await pg.wait_for_timeout(500)
        await r.mark('click', '.page-actions .btn-primary')
        await pg.locator('.shell input[type=file]').set_input_files('/home/claude/capture/maple-street-adu.pdf')
        await pg.wait_for_selector('.rbar', timeout=30000)
        await r.mark('review')
        await pg.wait_for_timeout(3200)
        await r.mark('flown', '.fcard.active')
        await r.stop()

        # C2: the finding, then Mark fixed
        r = Rec(pg, 'c2_fix'); await r.start()
        await r.mark('card', '.fcard.active')
        await r.mark('measured', '.fcard.active .mtable')
        await r.mark('code', '.fcard.active .code-chip')
        await r.mark('fix', '.fcard.active .fix')
        await pg.wait_for_timeout(2500)
        await r.mark('fixbtn', '.fcard.active .btn-gold')
        await pg.wait_for_timeout(400)
        await r.mark('click')
        await pg.locator('.fcard.active .btn-gold').click()
        await pg.wait_for_timeout(2600)
        await r.mark('end')
        await r.stop()

        # C3: revised set -> round comparison
        r = Rec(pg, 'c3_revision'); await r.start()
        await pg.wait_for_timeout(600)
        await r.mark('button', 'button:has-text("Upload revised set")')
        await pg.wait_for_timeout(500)
        await r.mark('click')
        await pg.locator('.rbar input[type=file]').set_input_files('/home/claude/capture/maple-street-adu-rev2.pdf')
        await pg.wait_for_selector('.rounds', timeout=30000)
        await r.mark('review')
        await pg.wait_for_timeout(1200)
        await r.mark('rounds', '.rounds')
        await pg.wait_for_timeout(2600)
        await r.stop()

        # C4: seal every remaining item -> Ready to submit
        r = Rec(pg, 'c4_seal'); await r.start()
        await pg.locator('.verdict-h').click()
        await pg.wait_for_timeout(500)
        await r.mark('start')
        for i in range(14):
            if await pg.locator('.ready-card').count():
                break
            if not await pg.locator('.fcard.active').count():
                await pg.keyboard.press('j'); await pg.wait_for_timeout(450)
            await pg.keyboard.press('f'); await pg.wait_for_timeout(1100)
        await r.mark('ready', '.ready-card')
        await pg.wait_for_timeout(2600)
        await r.mark('end')
        await r.stop()

        # Report
        await pg.locator('.ready-card .btn-gold').click()
        await pg.wait_for_timeout(3500)
        html = await pg.evaluate('window.__mock.lastDownload && window.__mock.lastDownload.data')
        open('/home/claude/capture/report.html', 'w').write(html or '')
        rp = await ctx.new_page()
        await rp.goto('file:///home/claude/capture/report.html'); await rp.wait_for_timeout(1200)
        r = Rec(rp, 'c5_report'); await r.start()
        await rp.wait_for_timeout(700)
        total = await rp.evaluate('document.documentElement.scrollHeight - innerHeight')
        steps = 90
        for i in range(steps + 1):
            k = i / steps
            e = k * k * (3 - 2 * k)
            await rp.evaluate(f'window.scrollTo(0, {total * 0.55 * e})')
            await rp.wait_for_timeout(33)
        await rp.wait_for_timeout(800)
        await r.stop()
        await b.close()

asyncio.run(main())
