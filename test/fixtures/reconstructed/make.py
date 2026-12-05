# Look-alike reconstructions of the four repo fixtures, built from the descriptions in the brief.
# They are NOT the repo fixtures; they reproduce the described conditions so the live build can be probed.
from reportlab.lib.pagesizes import landscape
from reportlab.pdfgen import canvas
W,H=24*72,18*72
def sheet(path, title, num, rooms, notes, extra=None, scale='1/4" = 1\'-0"'):
    c=canvas.Canvas(path,pagesize=(W,H))
    c.setFont('Helvetica-Bold',28); c.drawString(W-260,80,num)
    c.setFont('Helvetica',10)
    for i,t in enumerate(['SHEET TITLE',title,'SHEET NUMBER','DATE','11/20/2026','DRAWN BY','JL']): c.drawString(W-260,H-80-i*16,t)
    c.drawString(60,60,f'{title}   SCALE: {scale}')
    c.setFont('Helvetica',11)
    for (x,y,lines) in rooms:
        for i,l in enumerate(lines): c.drawCentredString(x,y-i*14,l)
    for i,n in enumerate(notes): c.drawString(60,H-120-i*15,n)
    if extra: extra(c)
    c.save()
ttl='FLOOR PLAN'
# p1: lexicon misses + boilerplate alarm note
sheet('test/fixtures/reconstructed/r1-labels.pdf',ttl,'A2.1',[
 (300,700,['LIVING ROOM','16\'-0" x 14\'-0"','9\'-0" CLG.']),
 (600,700,['KITCHEN','12\'-0" x 12\'-0"','9\'-0" CLG.']),
 (300,450,["OWNER'S SUITE","6'-6\" x 12'-0\"","9'-0\" CLG."]),
 (600,450,['BR 2','8\'-0" x 8\'-0"','9\'-0" CLG.']),
 (900,450,['BED 3','7\'-0" x 9\'-0"','9\'-0" CLG.'])],
 ['FLOOR PLAN NOTES','1. SMOKE AND CARBON MONOXIDE ALARMS SHALL BE INSTALLED PER CRC R314 AND R315.','2. ALL WORK PER 2025 CALIFORNIA RESIDENTIAL CODE.'])
# p2: bedroom dimensioned only by dimension strings
def dims(c):
    c.line(500,330,500+7.5*18,330); c.drawCentredString(500+7.5*9,336,'7\'-6"')
    c.line(470,350,470,350+8*18); c.drawString(440,350+4*18,'8\'-0"')
sheet('test/fixtures/reconstructed/r2-dimstrings.pdf',ttl,'A2.1',[
 (300,700,['LIVING ROOM','16\'-0" x 14\'-0"','9\'-0" CLG.']),
 (300,450,['BEDROOM 1','12\'-0" x 12\'-0"','9\'-0" CLG.']),
 (568,430,['BEDROOM 2','9\'-0" CLG.'])],
 ['FLOOR PLAN NOTES','1. SD = SMOKE ALARM, HARDWIRED, INTERCONNECTED. SEE LEGEND.'],extra=dims)
# p3: no lexicon-matching rooms at all
sheet('test/fixtures/reconstructed/r3-norooms.pdf',ttl,'A2.1',[
 (300,450,['SLEEPING AREA A','6\'-6" x 8\'-0"','6\'-8" CLG.']),
 (600,450,['NURSERY','6\'-6" x 8\'-0"','6\'-8" CLG.'])],
 ['FLOOR PLAN NOTES','1. VERIFY ALL DIMENSIONS IN FIELD.'])
# p4: Florida plans
sheet('test/fixtures/reconstructed/r4-florida.pdf',ttl,'A2.1',[
 (300,700,['LIVING ROOM','16\'-0" x 14\'-0"','9\'-0" CLG.']),
 (300,450,['BEDROOM 1','12\'-0" x 12\'-0"','9\'-0" CLG.'])],
 ['GENERAL NOTES','1. ALL WORK SHALL COMPLY WITH THE FLORIDA BUILDING CODE, RESIDENTIAL, 8TH EDITION (2023).','2. PROJECT: 812 LAKE AVE, ORLANDO, ORANGE COUNTY, FL 32801.','3. SD = SMOKE ALARM. EGRESS WINDOW AT EACH BEDROOM.'])
print('ok')
