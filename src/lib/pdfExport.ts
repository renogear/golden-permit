/*
  The report as a Letter PDF: the report HTML is laid out in a hidden frame, rendered with html2canvas,
  and sliced into pages that break between sections and table rows. Loaded on demand (code-split).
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
