"""Three-sheet synthetic plan set: floor plan (A1), schedules (A7), electrical (E1).
Not a real project. Tests that notes and schedules on other sheets are honoured."""
import sys
from reportlab.pdfgen import canvas
W, H = 1224, 792
FT = 18  # 1/4" = 1'-0"  -> 18 pt per foot
out = sys.argv[1] if len(sys.argv) > 1 else 'three-sheet-set.pdf'
c = canvas.Canvas(out, pagesize=(W, H))

def y(v): return H - v  # top-left coordinates

def frame(num, title):
    c.setFont('Helvetica-Bold', 11)
    c.drawCentredString(W/2 - 100, y(30), 'SYNTHETIC TEST DRAWING - NOT A REAL PROJECT - NOT FOR CONSTRUCTION')
    c.rect(1010, 20, 194, H - 40)
    c.setFont('Helvetica', 7); c.drawString(1020, y(60), 'PROJECT')
    c.setFont('Helvetica-Bold', 9); c.drawString(1020, y(74), 'GOLDEN PERMIT SET FIXTURE')
    c.setFont('Helvetica', 7); c.drawString(1020, y(110), 'PREPARED BY')
    c.setFont('Helvetica-Bold', 9); c.drawString(1020, y(124), 'TEST DESIGNER, LIC. 00000')
    c.setFont('Helvetica', 7); c.drawString(1020, y(560), 'SHEET TITLE')
    c.setFont('Helvetica-Bold', 14); c.drawString(1020, y(580), title)
    c.setFont('Helvetica', 7); c.drawString(1020, y(640), 'SHEET NUMBER')
    c.setFont('Helvetica-Bold', 28); c.drawString(1020, y(678), num)

def room(name, x, yy, wft, dft, clg="8'-0\" CLG."):
    w, d = wft * FT, dft * FT
    c.rect(x, y(yy + d), w, d)
    cx, cy = x + w/2, yy + d/2
    c.setFont('Helvetica-Bold', 9); c.drawCentredString(cx, y(cy - 6), name)
    fw, fi = int(wft), round((wft - int(wft)) * 12)
    dw, di = int(dft), round((dft - int(dft)) * 12)
    c.setFont('Helvetica', 7); c.drawCentredString(cx, y(cy + 5), f"{fw}'-{fi}\" x {dw}'-{di}\"")
    c.drawCentredString(cx, y(cy + 14), clg)

def tag(t, x, yy):
    c.circle(x, y(yy), 8); c.setFont('Helvetica', 8); c.drawCentredString(x, y(yy) - 3, t)

# A1 floor plan: no schedules, no alarm notes on this sheet
frame('A1', 'FLOOR PLAN')
room('LIVING ROOM', 80, 80, 16, 14)
room('KITCHEN', 80 + 16*FT, 80, 10, 14)
room('HALL', 80, 80 + 14*FT, 26, 3.5)
room('BEDROOM', 80, 80 + 17.5*FT, 12, 11)
room('BEDROOM 2', 80 + 12*FT, 80 + 17.5*FT, 10, 10)
room('BATH', 80 + 22*FT, 80 + 17.5*FT, 6, 8)
tag('A', 60, 80 + 23*FT)
tag('B', 80 + 17*FT, 80 + 27.5*FT + 14)
c.setFont('Helvetica-Bold', 10); c.drawString(80, y(740), 'FLOOR PLAN')
c.setFont('Helvetica', 8); c.drawString(80, y(752), 'SCALE: 1/4" = 1\'-0"')
c.showPage()

# A7 schedules
frame('A7', 'SCHEDULES')
c.setFont('Helvetica-Bold', 9); c.drawString(100, y(100), 'WINDOW SCHEDULE')
c.setFont('Helvetica-Bold', 7)
for x, t in ((100, 'MARK'), (160, 'SIZE'), (260, 'TYPE')): c.drawString(x, y(118), t)
c.setFont('Helvetica', 7)
for i, (m, sz, tp) in enumerate((('A', "4'-0\" x 4'-0\"", 'CASEMENT'), ('B', "3'-0\" x 4'-0\"", 'SLIDING'))):
    for x, t in ((102, m), (160, sz), (260, tp)): c.drawString(x, y(132 + i*13), t)
c.setFont('Helvetica-Bold', 9); c.drawString(100, y(200), 'DOOR SCHEDULE')
c.setFont('Helvetica-Bold', 7)
for x, t in ((100, 'MARK'), (160, 'SIZE'), (260, 'TYPE')): c.drawString(x, y(218), t)
c.setFont('Helvetica', 7)
for i, (m, sz, tp) in enumerate((('1', "3'-0\" x 6'-8\"", 'SWINGING'), ('2', "2'-8\" x 6'-8\"", 'SWINGING'))):
    for x, t in ((102, m), (160, sz), (260, tp)): c.drawString(x, y(232 + i*13), t)
c.showPage()

# E1 electrical: alarm and fan legend
frame('E1', 'ELECTRICAL PLAN')
c.setFont('Helvetica-Bold', 9); c.drawString(100, y(100), 'ELECTRICAL LEGEND')
c.setFont('Helvetica', 8)
for i, t in enumerate(('SMOKE ALARM, HARDWIRED WITH BATTERY BACKUP, INTERCONNECTED',
                       'CARBON MONOXIDE ALARM, COMBINATION UNIT',
                       'EXHAUST FAN, ENERGY STAR, DUCTED TO EXTERIOR, HUMIDISTAT CONTROLLED')):
    c.drawString(100, y(120 + i*14), t)
c.showPage()
c.save()
print('wrote', out)
