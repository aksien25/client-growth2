// Generator PDF minimal tanpa dependensi eksternal.
// Font Helvetica bawaan PDF, teks ASCII, tabel, dan bar chart sederhana.

const PAGE_W = 595;
const PAGE_H = 842;
const M = 40; // margin kiri/kanan

const C = {
  dark: [0.043, 0.063, 0.086],
  teal: [0.078, 0.722, 0.651],
  tealDeep: [0.055, 0.46, 0.41],
  sky: [0.22, 0.74, 0.97],
  text: [0.12, 0.15, 0.2],
  mute: [0.42, 0.47, 0.53],
  line: [0.86, 0.89, 0.92],
  card: [0.96, 0.975, 0.98],
  up: [0.055, 0.46, 0.41],
  down: [0.72, 0.42, 0.05],
  white: [1, 1, 1],
};

const esc = s => String(s ?? '')
  .replace(/[^\x20-\x7E]/g, '?')
  .replace(/\\/g, '\\\\')
  .replace(/\(/g, '\\(')
  .replace(/\)/g, '\\)');

const idr = n => {
  const v = Math.round(Number(n) || 0);
  const abs = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-Rp' : 'Rp') + abs;
};
const pctText = v => (v === null || v === undefined) ? 'belum ada pembanding'
  : `${v > 0 ? '+' : ''}${String(v).replace('.', ',')}% vs periode lalu`;
const fmtDate = s => {
  const [y, m, d] = s.split('-').map(Number);
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d} ${bulan[m - 1]} ${y}`;
};

class Page {
  constructor() { this.ops = []; }
  rect(x, y, w, h, color) {
    this.ops.push(`${color.join(' ')} rg ${x} ${y} ${w} ${h} re f`);
  }
  line(x1, y1, x2, y2, color, width = 0.6) {
    this.ops.push(`${color.join(' ')} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  }
  text(x, y, str, { size = 10, bold = false, color = C.text, align = 'left' } = {}) {
    const s = esc(str);
    const w = s.length * size * (bold ? 0.56 : 0.5);
    let tx = x;
    if (align === 'right') tx = x - w;
    if (align === 'center') tx = x - w / 2;
    this.ops.push(`BT ${color.join(' ')} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(2)} ${y.toFixed(2)} Td (${s}) Tj ET`);
  }
}

function buildReportPdf(report) {
  const pages = [];
  let pg;
  let top; // posisi dari atas halaman

  const Y = t => PAGE_H - t; // konversi koordinat "dari atas" ke PDF

  function newPage() {
    pg = new Page();
    pages.push(pg);
    top = 40;
  }

  function drawHeader(first) {
    if (!first) { top = 40; return; }
    pg.rect(0, Y(118), PAGE_W, 118, C.dark);
    pg.text(M, Y(36), 'START UP TALK  |  GROWTH DESK', { size: 8.5, bold: true, color: C.teal });
    pg.text(M, Y(64), `Laporan Kinerja ${report.label}`, { size: 22, bold: true, color: C.white });
    pg.text(M, Y(88), `Periode ${fmtDate(report.range.start)} s/d ${fmtDate(report.range.end)}`, { size: 10, color: [0.75, 0.8, 0.85] });
    pg.text(M, Y(104), `Dibuat: ${fmtDate(report.generated_at.slice(0, 10))}`, { size: 8.5, color: [0.6, 0.66, 0.72] });

    pg.text(M, Y(146), 'KLIEN', { size: 8, bold: true, color: C.mute });
    pg.text(M, Y(164), report.brand_name, { size: 15, bold: true });
    const sub = [report.campaign_name, report.package_name].filter(Boolean).join('  |  ');
    if (sub) pg.text(M, Y(180), sub, { size: 9.5, color: C.mute });
    top = 200;
  }

  function drawKpis() {
    const t = report.totals;
    const cards = [
      { label: 'TOTAL SPEND', value: idr(t.totalSpend), delta: pctText(report.change.spend) },
      { label: 'CHAT WA MASUK', value: String(t.totalChats), delta: pctText(report.change.chats) },
      { label: 'COST PER CHAT', value: idr(t.costPerChat), delta: pctText(report.change.costPerChat) },
      { label: 'HARI TERCATAT', value: `${t.activeDays} hari`, delta: `dari ${report.period === 'weekly' ? 7 : 30} hari` },
    ];
    const gap = 10;
    const w = (PAGE_W - 2 * M - gap * 3) / 4;
    cards.forEach((c, i) => {
      const x = M + i * (w + gap);
      pg.rect(x, Y(top + 66), w, 66, C.card);
      pg.rect(x, Y(top + 66), 3, 66, C.teal);
      pg.text(x + 12, Y(top + 18), c.label, { size: 7.5, bold: true, color: C.mute });
      pg.text(x + 12, Y(top + 40), c.value, { size: 13, bold: true });
      const isUp = c.delta.startsWith('+');
      const isDown = c.delta.startsWith('-');
      pg.text(x + 12, Y(top + 56), c.delta, { size: 7, color: isUp ? C.up : isDown ? C.down : C.mute });
    });
    top += 84;
  }

  function drawChart() {
    pg.text(M, Y(top + 12), 'Spend harian', { size: 11, bold: true });
    const chartTop = top + 28;
    const chartH = 110;
    const rows = report.rows;
    const baseY = Y(chartTop + chartH);
    pg.line(M, baseY, PAGE_W - M, baseY, C.line, 0.8);

    if (!rows.length) {
      pg.text(M, Y(chartTop + 50), 'Belum ada data pada periode ini.', { size: 10, color: C.mute });
      top = chartTop + chartH + 30;
      return;
    }
    const maxS = Math.max(...rows.map(r => r.daily_spend || 0), 1);
    const slot = (PAGE_W - 2 * M) / rows.length;
    const barW = Math.max(2, Math.min(26, slot * 0.6));
    rows.forEach((r, i) => {
      const h = Math.max(1, ((r.daily_spend || 0) / maxS) * (chartH - 6));
      const x = M + i * slot + (slot - barW) / 2;
      pg.rect(x, baseY, barW, h, C.teal);
      if (rows.length <= 10) {
        pg.text(x + barW / 2, baseY + h + 6, idr(r.daily_spend), { size: 6.5, color: C.mute, align: 'center' });
      }
      if (rows.length <= 10 || i % Math.ceil(rows.length / 10) === 0 || i === rows.length - 1) {
        pg.text(x + barW / 2, Y(chartTop + chartH + 12), r.date.slice(5), { size: 6.5, color: C.mute, align: 'center' });
      }
    });
    top = chartTop + chartH + 30;
  }

  function tableHeader() {
    pg.rect(M, Y(top + 16), PAGE_W - 2 * M, 16, C.dark);
    const cols = { date: M + 10, chats: M + 270, spend: M + 390, cpl: PAGE_W - M - 10 };
    pg.text(cols.date, Y(top + 11), 'TANGGAL', { size: 7.5, bold: true, color: C.white });
    pg.text(cols.chats, Y(top + 11), 'CHAT WA', { size: 7.5, bold: true, color: C.white, align: 'right' });
    pg.text(cols.spend, Y(top + 11), 'SPEND', { size: 7.5, bold: true, color: C.white, align: 'right' });
    pg.text(cols.cpl, Y(top + 11), 'CPL', { size: 7.5, bold: true, color: C.white, align: 'right' });
    top += 16;
    return cols;
  }

  function drawTable() {
    pg.text(M, Y(top + 12), 'Riwayat harian', { size: 11, bold: true });
    top += 22;
    let cols = tableHeader();
    const rowH = 15;
    const sorted = [...report.rows].reverse();
    sorted.forEach((r, i) => {
      if (top + rowH > PAGE_H - 60) {
        newPage();
        top = 40;
        cols = tableHeader();
      }
      if (i % 2 === 0) pg.rect(M, Y(top + rowH), PAGE_W - 2 * M, rowH, C.card);
      pg.text(cols.date, Y(top + 10.5), fmtDate(r.date), { size: 8 });
      pg.text(cols.chats, Y(top + 10.5), String(r.wa_chats), { size: 8, align: 'right' });
      pg.text(cols.spend, Y(top + 10.5), idr(r.daily_spend), { size: 8, align: 'right' });
      pg.text(cols.cpl, Y(top + 10.5), idr(r.cpl), { size: 8, align: 'right' });
      top += rowH;
    });
    if (report.rows.length) {
      top += 2;
      pg.line(M, Y(top), PAGE_W - M, Y(top), C.line, 0.8);
      top += 14;
      pg.text(cols.date, Y(top), 'Total', { size: 8.5, bold: true });
      pg.text(cols.chats, Y(top), String(report.totals.totalChats), { size: 8.5, bold: true, align: 'right' });
      pg.text(cols.spend, Y(top), idr(report.totals.totalSpend), { size: 8.5, bold: true, align: 'right' });
      pg.text(cols.cpl, Y(top), idr(report.totals.costPerChat), { size: 8.5, bold: true, align: 'right' });
    }
  }

  // ---- Susun halaman ----
  newPage();
  drawHeader(true);
  drawKpis();
  drawChart();
  drawTable();

  // Catatan kaki di setiap halaman
  const total = pages.length;
  pages.forEach((p, i) => {
    p.rect(M, Y(812), PAGE_W - 2 * M, 0.6, C.line);
    p.text(M, Y(826), 'Dibuat otomatis oleh Growth Desk. PPN 11% dihitung terpisah dari saldo ads dan paket.', { size: 7, color: C.mute });
    p.text(PAGE_W - M, Y(826), `Halaman ${i + 1} dari ${total}`, { size: 7, color: C.mute, align: 'right' });
  });

  return assemble(pages);
}

// Setiap karakter string = satu byte (latin1)
function toBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function assemble(pages) {
  const objs = {};
  const pageIds = pages.map((_, i) => 5 + i * 2);
  const contentIds = pages.map((_, i) => 6 + i * 2);

  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  pages.forEach((p, i) => {
    const content = p.ops.join('\n');
    objs[pageIds[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] `
      + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentIds[i]} 0 R >>`;
    objs[contentIds[i]] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });

  const maxId = Math.max(...Object.keys(objs).map(Number));
  let body = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const offsets = [];
  for (let id = 1; id <= maxId; id++) {
    offsets[id] = body.length;
    body += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xrefPos = body.length;
  let xref = `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= maxId; id++) {
    xref += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
  }
  body += xref + `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return toBytes(body);
}

export { buildReportPdf };
