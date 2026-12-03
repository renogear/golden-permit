"""Builds the investor demo film from the narration's real timing.

Every visual cue is tied to a word in Archie's lines. Missing lines get an estimated
length (and silence) until their audio is dropped into assets/archie/aNN.wav; then
re-run this script and every scene retimes.
"""
import json, os, subprocess, re

ROOT = '/home/claude/gp-film2'
VO = '/home/claude/gp-film/assets/archie'
FOOT = json.load  # placeholder

LINES = [
    (1, "When a plan checker finds a mistake on your plans, they draw one of these."),
    (2, "And every one sends the whole set back for another round."),
    (3, "The Golden Permit finds them before you submit."),
    (4, "Here's a real plan set. San Diego County publishes it for free. Fourteen sheets."),
    (5, "It reads every sheet, finds the floor plan, and checks it against the California code."),
    (6, "Even on the county's own drawing, it found three things a plan checker would send back."),
    (7, "The pieces along this wall add up to twenty-six foot seven. But the building is twenty-eight foot seven. One piece was never dimensioned."),
    (8, "Door three is in the schedule, with no size."),
    (9, "And no window is called out as the bedroom's emergency exit."),
    (10, "Each one shows what it measured, the rule it breaks, and how to fix it."),
    (11, "Fix it, and the cloud turns gold. When every one is gold, you're ready to submit."),
    (12, "And there's a report, ready to send with your plans."),
    (13, "Catch it before the city does."),
    (14, "The Golden Permit."),
]
GAP_BEFORE = {1: 0.5, 2: 0.3, 3: 0.55, 4: 0.75, 5: 0.25, 6: 0.35, 7: 0.45, 8: 0.45, 9: 0.45, 10: 0.35, 11: 0.45, 12: 0.4, 13: 0.7, 14: 0.75}


def dur_of(path):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).decode())


def words_of(n, text):
    """Word start times within the line: from the transcript when the audio exists, else proportional."""
    toks = re.findall(r"[\w']+", text.lower())
    wav = f'{VO}/a{n:02d}.wav'
    tr = f'{VO}/tr_a{n:02d}.json'
    if os.path.exists(wav):
        d = dur_of(wav)
        if os.path.exists(tr):
            t = json.load(open(tr))
            ws = t['words'] if isinstance(t, dict) else t
            got = [(re.sub(r"[^\w']", '', (w.get('text') or w.get('word') or '').lower()), w['start']) for w in ws]
            # align by order; transcripts can merge tokens ("26'7"), so fill gaps proportionally
            out, j = [], 0
            for i, tok in enumerate(toks):
                hit = None
                for k in range(j, min(j + 3, len(got))):
                    if got[k][0] == tok or got[k][0].startswith(tok[:4]):
                        hit = k
                        break
                if hit is not None:
                    out.append(got[hit][1]); j = hit + 1
                else:
                    out.append(None)
            for i in range(len(out)):
                if out[i] is None:
                    prev = next((out[k] for k in range(i - 1, -1, -1) if out[k] is not None), 0.1)
                    nxt = next((out[k] for k in range(i + 1, len(out)) if out[k] is not None), d - 0.3)
                    out[i] = (prev + nxt) / 2
            return d, toks, out, True
        return d, toks, [0.12 + i / len(toks) * (d - 0.45) for i in range(len(toks))], True
    d = 0.4 + len(toks) / 2.6
    return d, toks, [0.12 + i / len(toks) * (d - 0.45) for i in range(len(toks))], False


L = {}
t = 0.0
for n, text in LINES:
    t += GAP_BEFORE[n]
    d, toks, ws, real = words_of(n, text)
    L[n] = {'start': round(t, 3), 'dur': round(d, 3), 'toks': toks, 'w': ws, 'real': real}
    t += d
TOTAL = round(t + 2.4, 2)


def cue(n, word, nth=0):
    """Absolute time of a word in line n."""
    line = L[n]
    idx = [i for i, w in enumerate(line['toks']) if w.startswith(word.lower())]
    return round(line['start'] + line['w'][idx[nth]], 3)


def end(n):
    return round(L[n]['start'] + L[n]['dur'], 3)


# ---------- narration mix ----------
def mix():
    parts, filt = [], []
    k = 0
    for n, _ in LINES:
        wav = f'{VO}/a{n:02d}.wav'
        if not os.path.exists(wav):
            continue
        ms = int(L[n]['start'] * 1000)
        parts += ['-i', wav]
        filt.append(f'[{k}:a]aresample=48000,adelay={ms}|{ms}[a{k}]')
        k += 1
    filt.append(''.join(f'[a{i}]' for i in range(k)) + f'amix=inputs={k}:normalize=0,apad,atrim=0:{TOTAL}[out]')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', *parts, '-filter_complex', ';'.join(filt), '-map', '[out]', '-ac', '2', f'{ROOT}/assets/vo/narration.wav'], check=True)


# ---------- timings for each scene ----------
FT = {c: json.load(open(f'{ROOT}/assets/footage/{c}.json')) for c in ['r1_upload', 'r2_dim', 'r3_door', 'r4_egress', 'r5_seal', 'r6_report']}
ev = lambda c, k: FT[c]['events'][k]['t']

APP0 = round(L[4]['start'] - 0.55, 3)        # app scene starts as the seal carries in
OPEN_END = round(APP0 + 0.55, 3)
CLAIM0 = round(L[13]['start'] - 0.3, 3)
APP_END = round(CLAIM0 + 0.35, 3)
END0 = round(L[14]['start'] - 0.45, 3)
CLAIM_END = round(END0 + 0.3, 3)

# r1: click Upload on "real"; media starts 0.9 s before the click
click_up = cue(4, 'real')
v1_ms = round(ev('r1_upload', 'click') - 0.9, 3)
v1_s = round(click_up - 0.9, 3)
v1_d = round(FT['r1_upload']['duration'] - v1_ms - 0.05, 3)
# r2: the dimension card opens as line 7 starts
v2_s = round(L[7]['start'] - 0.35, 3)
v2_ms = 0.3
v2_d = round(FT['r2_dim']['duration'] - v2_ms - 0.05, 3)
v3_s = round(L[8]['start'] - 0.35, 3)
v3_ms = 0.3
v4_s = round(L[9]['start'] - 0.35, 3)
v3_d = round(min(FT['r3_door']['duration'] - v3_ms - 0.05, v4_s - v3_s - 0.1), 3)
v4_ms = 0.3
v4_d = round(FT['r4_egress']['duration'] - v4_ms - 0.05, 3)
# r5: Mark fixed clicked on "Fix"; Ready to submit lands on "ready"
click_fix = cue(11, 'fix')
ready_at = cue(11, 'ready')
r5_click, r5_ready = ev('r5_seal', 'click1'), ev('r5_seal', 'ready')
rate5 = round(max(0.8, min(1.8, (r5_ready - r5_click) / max(0.5, ready_at - click_fix))), 3)
v5_ms = round(max(0, r5_click - 0.6 * rate5), 3)
v5_s = round(click_fix - (r5_click - v5_ms) / rate5, 3)
v5_d = round((FT['r5_seal']['duration'] - v5_ms - 0.05) / rate5, 3)
click_export = round(cue(12, 'report') - 0.05, 3)
v6_s = round(click_export + 0.35, 3)
v6_d = round(APP_END - v6_s, 3)

T = dict(L=L, TOTAL=TOTAL, APP0=APP0, OPEN_END=OPEN_END, CLAIM0=CLAIM0, APP_END=APP_END, END0=END0, CLAIM_END=CLAIM_END)
json.dump({'lines': {n: {'start': L[n]['start'], 'dur': L[n]['dur'], 'real': L[n]['real']} for n in L}, 'total': TOTAL}, open(f'{ROOT}/timing.json', 'w'), indent=1)

# ---------- scenes ----------
FONTS = """
    @font-face { font-family: 'Geist'; font-weight: 500; src: url('assets/fonts/geist-sans-latin-500-normal.woff2') format('woff2'); }
    @font-face { font-family: 'Geist'; font-weight: 600; src: url('assets/fonts/geist-sans-latin-600-normal.woff2') format('woff2'); }
    @font-face { font-family: 'Geist'; font-weight: 700; src: url('assets/fonts/geist-sans-latin-700-normal.woff2') format('woff2'); }"""

WORDMARK_CSS = """
    .wm { position: absolute; white-space: nowrap; line-height: 1.1; letter-spacing: -0.045em; color: #14130F; font-family: 'Geist', sans-serif; }
    .wm .the { font-weight: 500; color: #5E5A50; }
    .wm .name { font-weight: 700; }
    .wm .i { position: relative; display: inline-block; }"""

JS_HELPERS = """
      function cloudPath(r, step) {
        var s = step || Math.max(9, Math.min(36, Math.min(r.w, r.h) / 5)), pts = [];
        function edge(x0, y0, x1, y1) { var len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / s)); for (var i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]); }
        edge(r.x, r.y, r.x + r.w, r.y); edge(r.x + r.w, r.y, r.x + r.w, r.y + r.h); edge(r.x + r.w, r.y + r.h, r.x, r.y + r.h); edge(r.x, r.y + r.h, r.x, r.y);
        var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
        for (var i = 1; i <= pts.length; i++) { var p = pts[i - 1], q = pts[i % pts.length], rad = (Math.hypot(q[0] - p[0], q[1] - p[1]) / 2) * 1.12; d += 'A' + rad.toFixed(1) + ' ' + rad.toFixed(1) + ' 0 0 1 ' + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }
        return d + 'Z';
      }
      // Gold tittle: a square sized to the i's stem, centred over the dotless i
      function placeTittle(wmId, tId, fs) {
        var wm = document.getElementById(wmId), node = wm.querySelector('.i').firstChild;
        var r = document.createRange(); r.setStart(node, 0); r.setEnd(node, 1);
        var g = r.getBoundingClientRect(), b = wm.getBoundingClientRect(), s = fs * 0.18;
        var el = document.getElementById(tId);
        el.style.width = s + 'px'; el.style.height = s + 'px';
        el.style.left = (g.left - b.left + g.width / 2 - s / 2 + fs * 0.012) + 'px';
        el.style.top = (g.top - b.top + fs * 0.115) + 'px';
        return { x: g.left + g.width / 2 + fs * 0.012, y: g.top + fs * 0.115 + s / 2, s: s };
      }"""

# Opening: the real county sheet, the cloud, the stamps, the cloud becomes the tittle
sheet_s0 = 2.0
opening = f"""<template>
  <style>{FONTS}{WORDMARK_CSS}
    #root {{ position: absolute; inset: 0; overflow: hidden; font-family: 'Geist', sans-serif; }}
    #op-ground {{ position: absolute; inset: 0; background: #F6F3EC; }}
    #op-sheet {{ position: absolute; left: 0; top: 0; width: 1224px; height: 792px; transform-origin: 0 0; }}
    #op-plan {{ position: absolute; left: 0; top: 0; width: 1224px; height: 792px; }}
    #op-svg {{ position: absolute; left: 0; top: 0; width: 1224px; height: 792px; overflow: visible; }}
    .op-cloud {{ fill: none; stroke: #C2321F; stroke-width: 2.4; stroke-linejoin: round; stroke-linecap: butt; }}
    .op-stamp {{ position: absolute; color: #C2321F; border: 6px double #C2321F; border-radius: 10px; padding: 14px 30px; font-weight: 600; letter-spacing: 0.06em; white-space: nowrap; mix-blend-mode: multiply; }}
    #op-stamp1 {{ left: 1040px; top: 180px; font-size: 60px; }}
    #op-stamp2 {{ left: 1260px; top: 352px; font-size: 52px; }}
    #op-src {{ position: absolute; left: 96px; bottom: 76px; font-size: 28px; font-weight: 500; color: #3D3A33; background: #F6F3ECEE; padding: 10px 16px; border-radius: 10px; }}
    #op-wm {{ left: 0; top: 0; font-size: 132px; transform-origin: 0 0; }}
    #op-tit {{ position: absolute; background: #E0A800; }}
    #op-sub {{ position: absolute; left: 0; right: 0; top: 640px; text-align: center; font-size: 44px; font-weight: 500; letter-spacing: -0.02em; color: #5E5A50; }}
  </style>
  <div id="root" data-composition-id="opening" data-width="1920" data-height="1080">
    <div id="op-ground"></div>
    <div id="op-sheet">
      <img id="op-plan" src="assets/img/planf.png" alt="San Diego County Plan F, sheet A1, floor plan" />
      <svg id="op-svg" viewBox="0 0 1224 792">
        <path id="op-c-str" class="op-cloud" pathLength="1" d="" />
        <path id="op-c-all" class="op-cloud" pathLength="1" d="" opacity="0" />
      </svg>
    </div>
    <div id="op-src">Sheet A1 · San Diego County standard plan F</div>
    <div id="op-stamp1" class="op-stamp">CORRECTIONS REQUIRED</div>
    <div id="op-stamp2" class="op-stamp">ROUND 2</div>
    <div id="op-wm" class="wm" data-layout-allow-overflow><span class="the">The </span><span class="name">Golden Perm<span class="i">ı</span>t</span><div id="op-tit"></div></div>
    <div id="op-sub">finds them before you submit</div>
  </div>
  <script>
    (function () {{{JS_HELPERS}
      var STR = {{ x: 238, y: 532, w: 476, h: 24 }}, ALL = {{ x: 458, y: 78, w: 36, h: 22 }};
      document.getElementById('op-c-str').setAttribute('d', cloudPath(STR, 12));
      document.getElementById('op-c-all').setAttribute('d', cloudPath(ALL, 8));
      // Wordmark centred in frame
      var wm = document.getElementById('op-wm'), wr = wm.getBoundingClientRect();
      var WX = (1920 - wr.width) / 2, WY = 430;
      wm.style.left = WX + 'px'; wm.style.top = WY + 'px';
      var tit = placeTittle('op-wm', 'op-tit', 132);
      var tl = gsap.timeline({{ paused: true }});
      function cam(cx, cy, s) {{ return {{ x: 960 - cx * s, y: 540 - cy * s, scale: s }}; }}
      // The sheet: start on the building, drift in toward the bottom wall
      tl.fromTo('#op-sheet', cam(476, 330, {sheet_s0}), Object.assign(cam(476, 400, 2.25), {{ duration: {round(cue(2, 'whole') + 0.2, 2)}, ease: 'none' }}), 0);
      tl.fromTo('#op-src', {{ opacity: 0 }}, {{ opacity: 1, duration: 0.4 }}, 0.2);
      // "draw one of these"
      tl.fromTo('#op-c-str', {{ strokeDasharray: 1, strokeDashoffset: 1 }}, {{ strokeDashoffset: 0, duration: 0.9, ease: 'power2.out' }}, {round(cue(1, 'draw') - 0.05, 2)});
      tl.set('#op-c-all', {{ opacity: 1 }}, {round(cue(1, 'these') - 0.1, 2)});
      tl.fromTo('#op-c-all', {{ strokeDasharray: 1, strokeDashoffset: 1 }}, {{ strokeDashoffset: 0, duration: 0.45, ease: 'power2.out' }}, {round(cue(1, 'these') - 0.1, 2)});
      // "sends the whole set back" / "another round"
      tl.fromTo('#op-stamp1', {{ opacity: 0, scale: 1.9, rotation: -8 }}, {{ opacity: 0.92, scale: 1, rotation: -8, duration: 0.16, ease: 'power4.in' }}, {round(cue(2, 'back') - 0.12, 2)});
      tl.fromTo('#op-stamp2', {{ opacity: 0, scale: 1.9, rotation: 6 }}, {{ opacity: 0.92, scale: 1, rotation: 6, duration: 0.16, ease: 'power4.in' }}, {round(cue(2, 'round') - 0.12, 2)});
      // Reveal: everything clears but the cloud, which collapses into the gold tittle
      var R0 = {round(L[3]['start'] - 0.45, 2)};
      tl.to(['#op-stamp1', '#op-stamp2', '#op-src', '#op-c-all'], {{ opacity: 0, duration: 0.3, ease: 'power2.in' }}, R0);
      tl.to('#op-plan', {{ opacity: 0, duration: 0.5, ease: 'power2.inOut' }}, R0 + 0.1);
      // Carry the string's cloud so its centre lands on the tittle, shrinking as it goes
      var cx = STR.x + STR.w / 2, cy = STR.y + STR.h / 2, s1 = 2.25;
      tl.to('#op-sheet', {{ x: tit.x - cx * s1, y: tit.y - cy * s1, scale: s1, duration: 0.55, ease: 'power3.inOut' }}, R0 + 0.05);
      tl.to('#op-c-str', {{ stroke: '#E0A800', duration: 0.3, ease: 'none' }}, R0 + 0.35);
      var sF = tit.s / (STR.w * 1.0);
      tl.to('#op-sheet', {{ x: tit.x - cx * sF * 4, y: tit.y - cy * sF * 4, scale: sF * 4, duration: 0.45, ease: 'power3.in' }}, R0 + 0.6);
      tl.to('#op-sheet', {{ opacity: 0, duration: 0.12 }}, R0 + 0.98);
      tl.fromTo('#op-tit', {{ scale: 0, rotation: 45 }}, {{ scale: 1, rotation: 0, duration: 0.4, ease: 'back.out(2.2)' }}, R0 + 0.95);
      // "The Golden Permit": the wordmark wipes in around its tittle
      tl.fromTo('#op-wm .the, #op-wm .name', {{ clipPath: 'inset(0 100% 0 0)' }}, {{ clipPath: 'inset(0 0% 0 0)', duration: 0.6, ease: 'power3.out' }}, {round(cue(3, 'golden') - 0.15, 2)});
      tl.fromTo('#op-sub', {{ opacity: 0, y: 10 }}, {{ opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }}, {round(cue(3, 'finds') - 0.05, 2)});
      // Carry: the wordmark shrinks into the app's sidebar logo as the app appears beneath
      var C0 = {round(APP0 - 0.1, 2)}, k = 21.6 / 132;
      tl.to('#op-sub', {{ opacity: 0, duration: 0.25 }}, C0 - 0.2);
      tl.to('#op-wm', {{ x: 24 - WX, y: 26 - WY - 1, scale: k, duration: 0.75, ease: 'power3.inOut' }}, C0);
      tl.to('#op-ground', {{ opacity: 0, duration: 0.45, ease: 'power2.inOut' }}, C0 + 0.3);
      tl.to('#op-wm', {{ opacity: 0, duration: 0.1 }}, C0 + 0.75);
      window.__timelines['opening'] = tl;
    }})();
  </script>
</template>
"""

# App: one camera over the real recordings
def L_(t):
    return round(t - APP0, 3)

cam_moves = []
def move(t, cx, cy, z, d=0.7, ease='power2.inOut'):
    cam_moves.append(f"move({L_(t)}, {cx}, {cy}, {z}, {d}, '{ease}');")

# timeline of the camera (absolute times)
move(cue(5, 'reads') - 0.2, 960, 540, 1, 0.3)
move(cue(5, 'reads') + 0.15, 930, 560, 1.07, round(cue(6, 'three') - 0.45 - (cue(5, 'reads') + 0.15), 2), 'sine.inOut')
move(cue(6, 'three') - 0.3, 1656, 160, 1.9, 0.7)                     # "3 items a plan reviewer would likely send back"
move(L[7]['start'] + 0.9, 960, 540, 1, 0.6)                            # card opens, sheet flies to the wall
move(cue(7, 'twenty', 0) - 0.25, 1680, 667, 2.05, 0.6)                         # measured row: ... = 26'-7"
move(cue(7, 'building') - 0.2, 784, 300, 2.2, 0.7)                      # the overall 28'-7"
move(cue(7, 'one', 0) - 0.15, 785, 805, 1.65, 0.75)                     # the bottom string
move(L[8]['start'] + 0.75, 960, 540, 1, 0.5)
move(cue(8, 'size') - 0.55, 784, 544, 2.1, 0.6)                         # door 3's row in the schedule
move(L[9]['start'] + 0.75, 960, 540, 1, 0.5)
move(cue(9, 'bedroom') - 0.4, 785, 544, 1.45, 0.7)                      # the bedroom
move(cue(9, 'bedroom') + 0.35, 792, 552, 1.56, round(cue(10, 'measured') - 0.35 - (cue(9, 'bedroom') + 0.35), 2), 'sine.inOut')
move(cue(10, 'measured') - 0.3, 1680, 673, 2.0, 0.6)
move(cue(10, 'rule') - 0.2, 1657, 584, 2.15, 0.5)
move(cue(10, 'fix') - 0.25, 1680, 868, 2.0, 0.5)
move(click_fix - 0.55, 1560, 980, 1.5, 0.5)
move(click_fix + 0.35, 960, 540, 1, 0.8)
move(ready_at - 0.35, 1656, 200, 1.75, 0.55)
move(v6_s - 0.02, 960, 540, 1, 0.01)

clicks = [
    (click_up, 1673, 99, 1.0, 0.55),
    (click_fix, 1518, 1029, 0.7, 0.4),
    (click_export, 1587, 243, 0.6, 0.45),
]
cursor_js = []
for (t0, x, y, sc, d) in clicks:
    cursor_js.append(f"tl.set('#ap-cursor', {{ x: {x + 160}, y: {y + 140}, scale: {sc} }}, {L_(t0 - d - 0.25)});")
    cursor_js.append(f"tl.to('#ap-cursor', {{ opacity: 1, duration: 0.15 }}, {L_(t0 - d - 0.2)});")
    cursor_js.append(f"tl.to('#ap-cursor', {{ x: {x - 4}, y: {y - 3}, duration: {d}, ease: 'power3.inOut' }}, {L_(t0 - d)});")
    cursor_js.append(f"click({L_(t0)}, {x}, {y});")
    cursor_js.append(f"tl.to('#ap-cursor', {{ opacity: 0, duration: 0.2 }}, {L_(t0 + 0.4)});")

h1_s, h1_d = round(v1_s + v1_d, 3), round(v2_s - (v1_s + v1_d), 3)
h2_s, h2_d = round(v2_s + v2_d, 3), round(v3_s - (v2_s + v2_d), 3)
h3_s, h3_d = round(v3_s + v3_d, 3), round(v4_s - (v3_s + v3_d), 3)
h4_s, h4_d = round(v4_s + v4_d, 3), round(v5_s - (v4_s + v4_d), 3)
h5_s, h5_d = round(v5_s + v5_d, 3), round(v6_s - (v5_s + v5_d), 3)
assert min(h1_d, h2_d, h3_d, h4_d, h5_d) > 0.05, (h1_d, h2_d, h3_d, h4_d, h5_d)

def media(id_, src, s, d, ms=0, rate=None, z=1, kind='video'):
    if kind == 'img':
        return f'<img id="{id_}" class="clip ap-media" src="{src}" data-start="{L_(s)}" data-duration="{d}" data-track-index="1" alt="" style="z-index:{z}" />'
    r = f' data-playback-rate="{rate}"' if rate else ''
    return f'<video id="{id_}" class="clip ap-media" src="{src}" data-start="{L_(s)}" data-duration="{d}" data-media-start="{ms}"{r} data-track-index="1" muted playsinline style="z-index:{z}"></video>'

clips_html = '\n      '.join([
    media('ap-v1', 'assets/footage/r1_upload.mp4', v1_s, v1_d, v1_ms, z=1),
    media('ap-h1', 'assets/img/r1_upload_end.jpg', h1_s, h1_d, kind='img', z=2),
    media('ap-v2', 'assets/footage/r2_dim.mp4', v2_s, v2_d, v2_ms, z=3),
    media('ap-h2', 'assets/img/r2_dim_end.jpg', h2_s, h2_d, kind='img', z=4),
    media('ap-v3', 'assets/footage/r3_door.mp4', v3_s, v3_d, v3_ms, z=5),
    media('ap-h3', 'assets/img/r3_door_end.jpg', h3_s, h3_d, kind='img', z=6),
    media('ap-v4', 'assets/footage/r4_egress.mp4', v4_s, v4_d, v4_ms, z=7),
    media('ap-h4', 'assets/img/r4_egress_end.jpg', h4_s, h4_d, kind='img', z=8),
    media('ap-v5', 'assets/footage/r5_seal.mp4', v5_s, v5_d, v5_ms, rate=rate5, z=9),
    media('ap-h5', 'assets/img/r5_seal_end.jpg', h5_s, h5_d, kind='img', z=10),
    media('ap-v6', 'assets/footage/r6_report.mp4', v6_s, v6_d, 0.3, rate=1.5, z=11),
])

app = f"""<template>
  <style>
    #root {{ position: absolute; inset: 0; overflow: hidden; background: #F6F3EC; }}
    #ap-cam {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; }}
    .ap-media {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; object-fit: contain; }}
    #ap-cursor {{ position: absolute; left: 0; top: 0; width: 46px; height: 46px; transform-origin: 0 0; z-index: 20; }}
    .ap-ring {{ position: absolute; left: 0; top: 0; width: 70px; height: 70px; margin: -35px 0 0 -35px; border-radius: 50%; border: 4px solid #E0A800; z-index: 19; opacity: 0; }}
  </style>
  <div id="root" data-composition-id="app" data-width="1920" data-height="1080">
    <div id="ap-cam" data-layout-allow-overflow>
      <!-- Screen recordings of The Golden Permit reading San Diego County's Plan F (2x capture) -->
      {clips_html}
      <div id="ap-ring" class="ap-ring"></div>
      <svg id="ap-cursor" viewBox="0 0 24 24" data-layout-ignore style="opacity:0">
        <path d="M4 2.5 L4 19.5 L8.6 15.4 L11.6 21.8 L14.6 20.4 L11.7 14.2 L18 14.2 Z" fill="#14130F" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
    </div>
  </div>
  <script>
    (function () {{
      var tl = gsap.timeline({{ paused: true }});
      function view(cx, cy, z) {{
        var x = 960 - cx * z, y = 540 - cy * z;
        x = Math.min(0, Math.max(1920 - 1920 * z, x)); y = Math.min(0, Math.max(1080 - 1080 * z, y));
        return {{ x: x, y: y, scale: z }};
      }}
      function move(t, cx, cy, z, d, ease) {{ tl.to('#ap-cam', Object.assign(view(cx, cy, z), {{ duration: d, ease: ease }}), t); }}
      function click(t, x, y) {{
        tl.to('#ap-cursor', {{ scale: '-=0.14', duration: 0.07, yoyo: true, repeat: 1, ease: 'power1.inOut' }}, t - 0.05);
        tl.fromTo('#ap-ring', {{ x: x, y: y, scale: 0.3, opacity: 0.95 }}, {{ scale: 1.25, opacity: 0, duration: 0.45, ease: 'power2.out' }}, t);
      }}
      tl.set('#ap-cam', view(960, 540, 1), 0);
      {chr(10).join('      ' + m for m in cam_moves).strip()}
      {chr(10).join('      ' + c for c in cursor_js).strip()}
      tl.to('#ap-cam', {{ scale: 1.05, x: -48, y: -10, duration: {round(v6_d, 2)}, ease: 'sine.out' }}, {L_(v6_s)});
      window.__timelines['app'] = tl;
    }})();
  </script>
</template>
"""

# Claim
cw = {w: round(cue(13, w) - CLAIM0, 3) for w in ['catch', 'it', 'before', 'the', 'city', 'does']}
claim = f"""<template>
  <style>{FONTS}
    @font-face {{ font-family: 'Instrument Serif'; font-style: italic; font-weight: 400; src: url('assets/fonts/instrument-serif-latin-400-italic.woff2') format('woff2'); }}
    #root {{ position: absolute; inset: 0; overflow: hidden; font-family: 'Geist', sans-serif; }}
    #cl-ground {{ position: absolute; inset: 0; background: #F6F3EC; }}
    #cl-line {{ position: absolute; left: 0; right: 0; top: 452px; text-align: center; font-size: 128px; font-weight: 700; letter-spacing: -0.05em; color: #14130F; white-space: nowrap; line-height: 1.1; }}
    #cl-line span {{ display: inline-block; }}
    #cl-w3 {{ color: #8F6A00; }}
    #cl-under {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; overflow: visible; }}
  </style>
  <div id="root" data-composition-id="claim" data-width="1920" data-height="1080">
    <div id="cl-ground"></div>
    <div id="cl-line" data-layout-allow-overflow>
      <span id="cl-w1">Catch</span> <span id="cl-w2">it</span> <span id="cl-w3">before</span> <span id="cl-w4">the</span> <span id="cl-w5">city</span> <span id="cl-w6">does.</span>
    </div>
    <svg id="cl-under" viewBox="0 0 1920 1080" data-layout-ignore>
      <rect id="cl-u" x="0" y="0" width="0" height="12" fill="#E0A800" />
    </svg>
  </div>
  <script>
    (function () {{
      var w = document.getElementById('cl-w3').getBoundingClientRect(), root = document.getElementById('root').getBoundingClientRect();
      var u = document.getElementById('cl-u');
      u.setAttribute('x', w.left - root.left + 4); u.setAttribute('y', w.bottom - root.top - 6);
      var full = w.width - 8;
      var tl = gsap.timeline({{ paused: true }});
      tl.fromTo('#cl-ground', {{ opacity: 0 }}, {{ opacity: 1, duration: 0.3, ease: 'power2.inOut' }}, 0);
      var at = {{ '#cl-w1': {cw['catch']}, '#cl-w2': {cw['it']}, '#cl-w3': {cw['before']}, '#cl-w4': {cw['the']}, '#cl-w5': {cw['city']}, '#cl-w6': {cw['does']} }};
      Object.keys(at).forEach(function (id) {{ tl.fromTo(id, {{ opacity: 0, scale: 1.08 }}, {{ opacity: 1, scale: 1, duration: 0.18, ease: 'power3.out' }}, Math.max(0.05, at[id] - 0.04)); }});
      tl.fromTo(u, {{ attr: {{ width: 0 }} }}, {{ attr: {{ width: full }}, duration: 0.4, ease: 'power3.out' }}, {cw['before']} + 0.15);
      window.__timelines['claim'] = tl;
    }})();
  </script>
</template>
"""

# End card: a red revision cloud collapses into the gold tittle; the wordmark wipes in
ec_golden = round(cue(14, 'golden') - END0, 3)
endcard = f"""<template>
  <style>{FONTS}{WORDMARK_CSS}
    #root {{ position: absolute; inset: 0; overflow: hidden; font-family: 'Geist', sans-serif; background: #F6F3EC; }}
    #ec-wm {{ left: 0; top: 0; font-size: 120px; }}
    #ec-tit {{ position: absolute; background: #E0A800; }}
    #ec-svg {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; overflow: visible; }}
    #ec-cta {{ position: absolute; left: 0; right: 0; top: 640px; text-align: center; font-size: 40px; font-weight: 500; letter-spacing: -0.02em; color: #3D3A33; white-space: nowrap; }}
    #ec-cta b {{ color: #C2321F; font-weight: 600; }}
  </style>
  <div id="root" data-composition-id="endcard" data-width="1920" data-height="1080">
    <svg id="ec-svg" viewBox="0 0 1920 1080" data-layout-ignore>
      <path id="ec-cloud" d="" fill="none" stroke="#C2321F" stroke-width="6" stroke-linejoin="round" pathLength="1" />
    </svg>
    <div id="ec-wm" class="wm" data-layout-allow-overflow><span class="the">The </span><span class="name">Golden Perm<span class="i">ı</span>t</span><div id="ec-tit"></div></div>
    <div id="ec-cta">Clear every <b>redline</b> before plan check.</div>
  </div>
  <script>
    (function () {{{JS_HELPERS}
      var wm = document.getElementById('ec-wm'), wr = wm.getBoundingClientRect();
      var WX = (1920 - wr.width) / 2, WY = 446;
      wm.style.left = WX + 'px'; wm.style.top = WY + 'px';
      var t = placeTittle('ec-wm', 'ec-tit', 120);
      // A revision cloud drawn round the spot where the tittle will sit
      var C = {{ x: t.x - 90, y: t.y - 58, w: 180, h: 116 }};
      document.getElementById('ec-cloud').setAttribute('d', cloudPath(C, 22));
      var tl = gsap.timeline({{ paused: true }});
      tl.fromTo('#ec-cloud', {{ strokeDasharray: 1, strokeDashoffset: 1 }}, {{ strokeDashoffset: 0, duration: 0.65, ease: 'power2.out' }}, 0.1);
      tl.to('#ec-cloud', {{ scale: 0.08, opacity: 0, stroke: '#E0A800', transformOrigin: t.x + 'px ' + t.y + 'px', duration: 0.45, ease: 'power3.in' }}, {ec_golden} - 0.45);
      tl.fromTo('#ec-tit', {{ scale: 0, rotation: 45 }}, {{ scale: 1, rotation: 0, duration: 0.4, ease: 'back.out(2.2)' }}, {ec_golden} - 0.05);
      tl.fromTo('#ec-wm .the, #ec-wm .name', {{ clipPath: 'inset(0 100% 0 0)' }}, {{ clipPath: 'inset(0 0% 0 0)', duration: 0.6, ease: 'power3.out' }}, {ec_golden} + 0.05);
      tl.fromTo('#ec-cta', {{ opacity: 0 }}, {{ opacity: 1, duration: 0.4, ease: 'power2.out' }}, {ec_golden} + 0.9);
      window.__timelines['endcard'] = tl;
    }})();
  </script>
</template>
"""

index = f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: #F6F3EC; }}
      #root {{ position: relative; width: 1920px; height: 1080px; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{TOTAL}" data-width="1920" data-height="1080">
      <div id="app" data-composition-id="app" data-composition-src="compositions/app.html" data-start="{APP0}" data-duration="{round(APP_END - APP0, 3)}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:1"></div>
      <div id="opening" data-composition-id="opening" data-composition-src="compositions/opening.html" data-start="0" data-duration="{round(OPEN_END + 0.3, 3)}" data-track-index="2" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:2"></div>
      <div id="claim" data-composition-id="claim" data-composition-src="compositions/claim.html" data-start="{CLAIM0}" data-duration="{round(CLAIM_END - CLAIM0, 3)}" data-track-index="2" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:3"></div>
      <div id="endcard" data-composition-id="endcard" data-composition-src="compositions/endcard.html" data-start="{END0}" data-duration="{round(TOTAL - END0, 3)}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:4"></div>
      <audio id="vo" class="clip" src="assets/vo/narration.wav" data-start="0" data-duration="{TOTAL}" data-track-index="3" data-volume="1"></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
"""

for name, html in [('compositions/opening.html', opening), ('compositions/app.html', app), ('compositions/claim.html', claim), ('compositions/endcard.html', endcard), ('index.html', index)]:
    open(f'{ROOT}/{name}', 'w').write(html)
mix()
missing = [n for n in L if not L[n]['real']]
print(f'total {TOTAL}s; missing lines (estimated, silent): {missing}')
for n in L:
    print(n, L[n]['start'], L[n]['dur'], 'real' if L[n]['real'] else 'EST')
print('v5 rate', rate5, 'holds', h1_d, h2_d, h3_d, h4_d, h5_d)
