/*
  The report as a Letter PDF: the report HTML is laid out in a hidden frame, rendered with html2canvas,
  and sliced into pages that break between sections and table rows. Each page also carries an invisible
  text layer placed over the words, so the PDF can be searched and comments copied out of it.
  Loaded on demand (code-split).
*/
import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'


// Renders the report HTML into a Letter PDF. Page breaks fall between sections, rows and images.
export async function reportPdf(html: string, opts: { title?: string } = {}): Promise<Blob> {
  const W = 900; // CSS px width of the content column
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:1200px;border:0;visibility:hidden`;
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html.replace("</head>", "<style>body{background:#fff!important}main{max-width:none!important;padding:0!important;margin:0!important}section{break-inside:auto}</style></head>"));
    doc.close();
    await new Promise<unknown>((r) => (doc.readyState === "complete" ? r(undefined) : frame.addEventListener("load", r, { once: true })));
    if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
    await Promise.all([...doc.images].map((im) => (im.complete ? 0 : im.decode().catch(() => 0))));
    const main = (doc.querySelector("main") || doc.body) as HTMLElement;
    frame.style.height = main.scrollHeight + 20 + "px";
    const top0 = main.getBoundingClientRect().top;
    const total = main.scrollHeight;
    // candidate break positions (CSS px from top of main)
    const cuts = new Set([total]);
    const at = (el: Element) => cuts.add(Math.round(el.getBoundingClientRect().top - top0));
    // Break before a section (keeps its heading with its content) or between data rows, never under a heading.
    main.querySelectorAll("section,footer").forEach(at);
    main.querySelectorAll("table").forEach((t) => {
      [...t.querySelectorAll("tr")].filter((r) => r.querySelector("td")).slice(1).forEach(at);
    });
    const words = textRuns(main, top0);
    const sorted = [...cuts].filter((y) => y > 0).sort((a, b) => a - b);
    const scale = 2;
    const canvas = await html2canvas(main, { scale, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth: W });

    const pdf = new jsPDF({ unit: "pt", format: "letter", compress: true });
    const PW = 612, PH = 792, M = 40, FOOT = 22;
    const cw = PW - 2 * M;
    const k = cw / W; // pt per css px
    const maxH = Math.floor((PH - 2 * M - FOOT) / k);
    const pages: [number, number][] = [];
    let y = 0;
    while (y < total - 2) {
      let limit = y + maxH;
      let best = sorted.filter((c) => c > y + 40 && c <= limit).pop();
      if (!best) best = Math.min(limit, total);
      pages.push([y, best]);
      y = best;
    }
    const name = opts.title || "Golden Permit pre-check report";
    pages.forEach(([a, b], i) => {
      if (i) pdf.addPage();
      const h = b - a;
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = Math.max(1, Math.round(h * scale));
      const sx = slice.getContext("2d")!;
      sx.fillStyle = "#fff";
      sx.fillRect(0, 0, slice.width, slice.height);
      sx.drawImage(canvas, 0, Math.round(a * scale), canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      pdf.addImage(slice.toDataURL("image/jpeg", 0.9), "JPEG", M, M, cw, h * k, undefined, "FAST");
      // Invisible text over the picture: one run per line of a text node, sized to the line's box
      pdf.setFont("helvetica", "normal");
      for (const r of words) {
        if (r.y < a || r.y + r.h > b + 1) continue;
        const size = Math.max(1, r.h * k * 0.8);
        pdf.setFontSize(size);
        const str = r.text.replace(/≈\s?/g, "about ").replace(/≥\s?/g, ">= ").replace(/≤\s?/g, "<= ").replace(/→/g, "->").replace(/[^\x00-\xFF’‘“”–—•…×]/g, "");
        if (!str) continue;
        const natural = pdf.getTextWidth(str);
        const hs = natural > 0 ? (r.w * k) / natural : 1;
        pdf.text(str, M + r.x * k, M + (r.y - a + r.h * 0.8) * k, { renderingMode: "invisible", horizontalScale: hs } as never);
      }
      pdf.setDrawColor(230, 224, 211);
      pdf.setLineWidth(0.6);
      pdf.line(M, PH - M - 8, PW - M, PH - M - 8);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.5);
      pdf.setTextColor(94, 90, 80);
      pdf.text(name, M, PH - M + 4);
      pdf.text(`Page ${i + 1} of ${pages.length}`, PW - M, PH - M + 4, { align: "right" });
    });
    pdf.setProperties({ title: name, creator: "Golden Permit" });
    return pdf.output("blob");
  } finally {
    frame.remove();
  }
}

/** Each rendered line of text in `root`, in CSS px from the top of `root`. Words are grouped by the line box they fall in. */
export function textRuns(root: HTMLElement, top0: number): { text: string; x: number; y: number; w: number; h: number }[] {
  const out: { text: string; x: number; y: number; w: number; h: number }[] = [];
  const left0 = root.getBoundingClientRect().left;
  const doc = root.ownerDocument;
  const walk = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const range = doc.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.textContent ?? "";
    if (!t.trim()) continue;
    const el = n.parentElement;
    if (el && /^(SCRIPT|STYLE)$/.test(el.tagName)) continue;
    let line: { text: string; x: number; y: number; w: number; h: number } | null = null;
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const x = r.left - left0, y = r.top - top0;
      if (line && Math.abs(y - line.y) < r.height * 0.5) {
        line.text += " " + m[0];
        line.w = x + r.width - line.x;
      } else {
        if (line) out.push(line);
        line = { text: m[0], x, y, w: r.width, h: r.height };
      }
    }
    if (line) out.push(line);
  }
  return out;
}
