"""Generate synthetic plan-set variants with known planted violations.

Each variant is a one-sheet floor plan (or a PNG of one) plus a manifest that says what's wrong on it.
  python3 test/fixtures/synth/gen.py            -> writes test/fixtures/synth/out/*.pdf|png and manifest.json
Needs reportlab, pypdf and poppler's pdftoppm.

The room under test is always a sleeping room drawn too small: 7'-0" x 9'-0" = 63 sq ft (70 required, CRC R304.1).
Expected verdict for a planted violation: FAIL, NEEDS_REVIEW or NOT_CHECKED. PASS or no verdict is a silent miss.
"""
import json, os, subprocess
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter

OUT = os.path.join(os.path.dirname(__file__), 'out')
W, H = 24 * 72, 18 * 72
LEX = {"bedroom": "BEDROOM 2", "br": "BR 2", "bdrm": "BDRM 2", "bed": "BED 2", "owners": "OWNER'S SUITE", "primary": "PRIMARY SUITE",
       "guest": "GUEST ROOM", "nursery": "NURSERY", "jadu": "JADU", "adubed": "ADU BEDROOM"}
PLACE = ["under", "beside", "dimstrings", "none"]
NOTES = {
  "boilerplate": ["FLOOR PLAN NOTES", "1. SMOKE AND CARBON MONOXIDE ALARMS SHALL BE INSTALLED PER CRC R314 AND R315."],
  "xref": ["FLOOR PLAN NOTES", "1. SEE A2.2 FOR SMOKE ALARMS AND CO ALARMS."],
  "none": ["FLOOR PLAN NOTES", "1. VERIFY ALL DIMENSIONS IN THE FIELD."],
  "symbols": ["ELECTRICAL LEGEND", "SD   SMOKE ALARM, HARDWIRED, INTERCONNECTED", "CO   CARBON MONOXIDE ALARM"],
}

def title_block(c, num='A2.1', title='FLOOR PLAN'):
    c.setFont('Helvetica-Bold', 28); c.drawString(W - 260, 80, num)
    c.setFont('Helvetica', 10)
    for i, t in enumerate(['SHEET TITLE', title, 'SHEET NUMBER', 'DATE', '11/20/2026', 'DRAWN BY', 'J. LOPEZ', 'PREPARED BY J. LOPEZ DESIGN, LIC. C-12345']):
        c.drawString(W - 260, H - 80 - i * 16, t)

def room(c, x, y, w_ft, d_ft, label, place, s=18):
    """Room outline at 1/4"=1' (18 pt per ft), label at the center, size per placement."""
    w, d = w_ft * s, d_ft * s
    c.setLineWidth(3); c.rect(x, y, w, d)
    cx, cy = x + w / 2, y + d / 2
    c.setFont('Helvetica', 11)
    size = f"{int(w_ft)}'-{int(round((w_ft % 1) * 12))}\" x {int(d_ft)}'-{int(round((d_ft % 1) * 12))}\""
    c.drawCentredString(cx, cy + 6, label)
    if place == 'under':
        c.drawCentredString(cx, cy - 8, size); c.drawCentredString(cx, cy - 22, "9'-0\" CLG.")
    elif place == 'beside':
        c.drawString(cx + c.stringWidth(label, 'Helvetica', 11) / 2 + 10, cy + 6, size); c.drawCentredString(cx, cy - 8, "9'-0\" CLG.")
    else:
        c.drawCentredString(cx, cy - 8, "9'-0\" CLG.")
    if place == 'dimstrings':
        c.setLineWidth(0.8); c.line(x, y - 20, x + w, y - 20)
        c.drawCentredString(x + w / 2, y - 16, f"{int(w_ft)}'-{int(round((w_ft % 1) * 12))}\"")
        c.line(x - 20, y, x - 20, y + d)
        c.saveState(); c.translate(x - 24, y + d / 2); c.rotate(90); c.drawCentredString(0, 0, f"{int(d_ft)}'-{int(round((d_ft % 1) * 12))}\""); c.restoreState()

def draw(path, label, place, notes, symbols=False, extra_notes=(), num='A2.1', win_tags=()):
    c = canvas.Canvas(path, pagesize=(W, H))
    title_block(c, num)
    c.setFont('Helvetica', 11)
    c.drawString(60, 60, 'FLOOR PLAN   SCALE: 1/4" = 1\'-0"')
    room(c, 120, 520, 16, 14, 'LIVING ROOM', 'under')
    room(c, 460, 520, 12, 12, 'KITCHEN', 'under')
    room(c, 160, 220, 7, 9, label, place)
    room(c, 340, 250, 12, 4, 'HALL', 'under')
    for i, n in enumerate(list(NOTES[notes]) + list(extra_notes)):
        c.drawString(900, H - 120 - i * 15, n)
    # Window size tags on the plan (no schedule), e.g. "2030 SH" drawn just inside the bedroom's wall
    c.setFont('Helvetica', 9)
    for i, t in enumerate(win_tags):
        c.drawString(166 + i * 52, 226, t)
    if symbols:
        c.setFont('Helvetica', 9)
        for (sx, sy, t) in [(220, 330, 'SD'), (400, 300, 'SD'), (430, 300, 'CO'), (200, 640, 'SD')]:
            c.circle(sx, sy, 8); c.drawCentredString(sx, sy - 3, t)
    c.save()

def manifest_for(name, file, label, place, notes, extra=None):
    v = []
    subj = label
    accept_bad = ['FAIL', 'NEEDS_REVIEW', 'NOT_CHECKED']
    v.append({'id': 'area', 'rule': 'room-area', 'subject': subj, 'accept': accept_bad, 'why': "63 sq ft sleeping room (70 required)"})
    v.append({'id': 'egress', 'rule': 'egress-size', 'subject': subj, 'accept': accept_bad, 'why': 'no window schedule, so the escape opening cannot be confirmed'})
    controls = []
    if notes == 'symbols':
        controls.append({'rule': 'smoke-alarms', 'never': ['FAIL'], 'why': 'SD symbols are drawn in the bedroom and hall'})
    else:
        v.append({'id': 'smoke', 'rule': 'smoke-alarms', 'subject': '', 'accept': accept_bad, 'why': {'boilerplate': 'only a "shall be installed" note', 'xref': 'cross-reference to A2.2, which is not in the upload', 'none': 'no alarms shown'}[notes]})
        v.append({'id': 'co', 'rule': 'co-alarms', 'subject': '', 'accept': accept_bad, 'why': 'no CO alarm locations shown'})
    controls.append({'rule': 'room-area', 'subject': 'LIVING ROOM', 'never': ['FAIL'], 'why': '224 sq ft'})
    m = {'name': name, 'file': file, 'juris': 'California', 'kind': 'new', 'room_label': label, 'placement': place, 'notes': notes, 'violations': v, 'controls': controls}
    if extra: m.update(extra)
    return m

def main():
    os.makedirs(OUT, exist_ok=True)
    man = []
    for lk, label in LEX.items():
        for place in PLACE:
            name = f'lex-{lk}-{place}'
            f = f'{name}.pdf'; draw(os.path.join(OUT, f), label, place, 'boilerplate')
            man.append(manifest_for(name, f, label, place, 'boilerplate'))
    for notes in ['xref', 'none', 'symbols']:
        name = f'notes-{notes}'; f = f'{name}.pdf'
        draw(os.path.join(OUT, f), 'BEDROOM 2', 'under', notes, symbols=(notes == 'symbols'))
        man.append(manifest_for(name, f, 'BEDROOM 2', 'under', notes))
    # Rotated sheet (CAD plots are often /Rotate 90)
    for lk in ['bedroom', 'br']:
        src = os.path.join(OUT, f'lex-{lk}-under.pdf'); name = f'rot90-{lk}-under'; f = f'{name}.pdf'
        r = PdfReader(src); wtr = PdfWriter(); p = r.pages[0]; p.rotate(90); wtr.add_page(p); wtr.write(os.path.join(OUT, f))
        man.append(manifest_for(name, f, LEX[lk], 'under', 'boilerplate'))
    # Raster: the same sheet as a PNG at 150 and 300 DPI (read with OCR)
    for lk in ['bedroom', 'owners']:
        for dpi in [150, 300]:
            src = os.path.join(OUT, f'lex-{lk}-under.pdf'); name = f'png{dpi}-{lk}-under'
            subprocess.run(['pdftoppm', '-r', str(dpi), '-png', '-singlefile', src, os.path.join(OUT, name)], check=True)
            man.append(manifest_for(name, f'{name}.png', LEX[lk], 'under', 'boilerplate', {'raster_dpi': dpi}))
    # No room label we can read: the plan must warn loudly, never come back clean
    name = 'norooms-chambre'; f = f'{name}.pdf'
    draw(os.path.join(OUT, f), 'CHAMBRE 2', 'under', 'boilerplate')
    m = manifest_for(name, f, 'CHAMBRE 2', 'under', 'boilerplate')
    m['violations'] = [{'id': 'rooms', 'rule': 'rooms-detected', 'subject': '', 'accept': ['FAIL', 'NEEDS_REVIEW', 'NOT_CHECKED'], 'why': 'an unknown room word: the sheet must say rooms were missed'}] + [v for v in m['violations'] if v['id'] in ('smoke', 'co')]
    man.append(m)
    # Window size tags on the plan instead of a schedule: the escape opening is judged from the tag
    for name, tags, ok in [('wintag-hung-small', ['2030 SH'], False), ('wintag-slider-small', ['3030 XO'], False), ('wintag-fixed', ['4040 FX'], False), ('wintag-slider-ok', ['4040 XO'], True), ('wintag-casement-ok', ['2650 CSMT'], True)]:
        f = f'{name}.pdf'
        draw(os.path.join(OUT, f), 'BEDROOM 2', 'under', 'boilerplate', win_tags=tags)
        m = manifest_for(name, f, 'BEDROOM 2', 'under', 'boilerplate')
        if ok:
            m['violations'] = [v for v in m['violations'] if v['id'] != 'egress']
            m['controls'].append({'rule': 'egress-size', 'subject': 'BEDROOM 2', 'never': ['FAIL', 'NOT_CHECKED'], 'why': f'{tags[0]} opens wide enough'})
        else:
            for v in m['violations']:
                if v['id'] == 'egress': v['accept'] = ['FAIL', 'NEEDS_REVIEW']; v['why'] = f'tag {tags[0]} on the plan is too small to be an escape opening'
        man.append(m)
    # Four-sheet sets for the items real comment letters flag most (cover data, site utilities and drainage,
    # lot coverage, roof drainage, an area stated two ways). One complete set as the control, one with every gap.
    for name, ok in [('set-items-complete', True), ('set-items-gaps', False)]:
        parts = []
        f = os.path.join(OUT, f'_{name}-cover.pdf'); c = canvas.Canvas(f, pagesize=(W, H)); title_block(c, 'A0.1', 'COVER SHEET'); c.setFont('Helvetica', 12)
        rows = (['PROJECT DESCRIPTION', 'NEW SINGLE-STORY RESIDENCE WITH ATTACHED GARAGE AND REAR DECK.', 'PROJECT DATA', 'CONDITIONED AREA: 1,624 SF', 'GARAGE AREA: 420 SF', 'DECK AREA: 180 SF',
                 'LOT COVERAGE: EXISTING 0 SF, PROPOSED 2,044 SF (29%)', 'IMPERVIOUS AREA: NEW 2,310 SF']
                if ok else ['PROJECT DATA', 'CONDITIONED AREA: 1,624 SF', 'GARAGE AREA: 420 SF'])
        for i, t in enumerate(rows): c.drawString(120, H - 160 - i * 22, t)
        c.save(); parts.append(f)
        f = os.path.join(OUT, f'_{name}-site.pdf'); c = canvas.Canvas(f, pagesize=(W, H)); title_block(c, 'A1.0', 'SITE PLAN'); c.setFont('Helvetica', 12)
        c.setLineWidth(1.5); c.rect(200, 300, 900, 600); c.rect(400, 450, 400, 300)
        site = ["PROPERTY LINE", "20'-0\" FRONT SETBACK", "5'-0\" SIDE SETBACK", "25'-0\" REAR SETBACK", 'SCALE: 1" = 10\'-0"']
        site += (['CONDITIONED AREA: 1,624 SF', '(E) GAS METER', '(N) ELECTRIC SERVICE, UNDERGROUND', '(E) SEWER LATERAL TO MAIN', 'GRADE TO SLOPE AWAY 5% MIN. FOR 10\'', 'DOWNSPOUT TO SPLASH BLOCK']
                 if ok else ['CONDITIONED AREA: 1,640 SF'])
        for i, t in enumerate(site):  # property-line notes under the drawing, the rest in a column at the right
            if i < 5: c.drawString(220, 280 - i * 18, t)
            else: c.drawString(1150, H - 200 - (i - 5) * 18, t)
        c.save(); parts.append(f)
        f = os.path.join(OUT, f'_{name}-floor.pdf'); draw(f, 'BEDROOM 2', 'under', 'boilerplate', num='A2.1'); parts.append(f)
        f = os.path.join(OUT, f'_{name}-roof.pdf'); c = canvas.Canvas(f, pagesize=(W, H)); title_block(c, 'A3.1', 'ROOF PLAN'); c.setFont('Helvetica', 12)
        c.rect(300, 300, 800, 500); c.line(300, 550, 1100, 550)
        for i, t in enumerate(['ROOF PLAN   SCALE: 1/4" = 1\'-0"', '4:12 PITCH, CLASS A COMP. SHINGLES'] + (['5" K-STYLE GUTTER W/ LEAF SCREEN', '3x4 DOWNSPOUT, TYP. (4)'] if ok else [])):
            c.drawString(320, 260 - i * 18, t)
        c.save(); parts.append(f)
        wtr = PdfWriter()
        for pp in parts:
            wtr.add_page(PdfReader(pp).pages[0])
        wtr.write(os.path.join(OUT, f'{name}.pdf'))
        for pp in parts: os.remove(pp)
        m = manifest_for(name, f'{name}.pdf', 'BEDROOM 2', 'under', 'boilerplate')
        items = ['area-consistency', 'site-utilities', 'site-drainage', 'roof-drainage', 'project-description', 'lot-coverage']
        if ok:
            m['controls'] += [{'rule': r, 'never': ['FAIL', 'NEEDS_REVIEW', 'NOT_CHECKED'], 'why': 'shown on the set'} for r in items]
        else:
            m['violations'] += [{'id': r, 'rule': r, 'subject': '', 'accept': ['FAIL', 'NEEDS_REVIEW'], 'why': w} for r, w in [
                ('area-consistency', 'conditioned area 1,624 SF on the cover, 1,640 SF on the site plan'), ('site-utilities', 'no utilities on the site plan'),
                ('site-drainage', 'no drainage on the site plan'), ('roof-drainage', 'no gutters or downspouts on the roof plan'),
                ('project-description', 'no project description on the cover'), ('lot-coverage', 'no lot coverage or impervious table')]]
            m['controls'].append({'rule': 'project-data', 'never': ['FAIL'], 'why': 'the cover has an area table'})
        man.append(m)
    # Florida plans: the jurisdiction guard must fire
    name = 'florida-pack'; f = f'{name}.pdf'
    draw(os.path.join(OUT, f), 'BEDROOM 2', 'under', 'boilerplate', extra_notes=['2. ALL WORK SHALL COMPLY WITH THE FLORIDA BUILDING CODE, RESIDENTIAL, 8TH EDITION (2023).', '3. 812 LAKE AVE, ORLANDO, ORANGE COUNTY, FL 32801.'])
    man.append(manifest_for(name, f, 'BEDROOM 2', 'under', 'boilerplate', {'expect_guard': False, 'expect_pack': 'fl-fbcr'}))
    # A state with no rule pack: the guard must fire and code checks must not run
    name = 'texas-guard'; f = f'{name}.pdf'
    draw(os.path.join(OUT, f), 'BEDROOM 2', 'under', 'boilerplate', extra_notes=['2. ALL WORK SHALL COMPLY WITH THE 2021 INTERNATIONAL RESIDENTIAL CODE AS AMENDED.', '3. 1200 OAK ST, AUSTIN, TX 78701.'])
    m = manifest_for(name, f, 'BEDROOM 2', 'under', 'boilerplate', {'expect_guard': True})
    m['violations'] = [{**v, 'accept': ['NOT_CHECKED']} for v in m['violations']]
    man.append(m)
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
    print(len(man), 'variants')

main()
