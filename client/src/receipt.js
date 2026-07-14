// Opens a plain, dependency-free printable window and triggers the browser's
// print dialog. Deliberately NOT rendered inside the app's own DOM (a
// separate window instead) -- that way printing never fights with the app's
// own layout/CSS, and it works identically for a thermal receipt printer or
// a regular A4 printer via "Save as PDF".
export function printReceipt({ title, subtitle, meta = [], lines = [], total, footer }) {
  const win = window.open("", "_blank", "width=380,height=600");
  if (!win) {
    alert("Pop-up blocked — allow pop-ups for this site to print receipts.");
    return;
  }

  const rows = lines
    .map(
      (l) => `
        <tr>
          <td>${escapeHtml(l.label)}</td>
          <td style="text-align:right;">${escapeHtml(l.value)}</td>
        </tr>`
    )
    .join("");

  const metaRows = meta
    .map((m) => `<div class="meta-row"><span>${escapeHtml(m.label)}</span><span>${escapeHtml(m.value)}</span></div>`)
    .join("");

  win.document.write(`
    <html>
      <head>
        <title>${escapeHtml(title)}</title>
        <style>
          * { box-sizing: border-box; }
          body { font-family: 'Courier New', monospace; padding: 16px; color: #111; width: 300px; margin: 0 auto; }
          h1 { font-size: 15px; text-align: center; margin: 0 0 2px 0; letter-spacing: 1px; }
          .subtitle { text-align: center; font-size: 11px; color: #444; margin-bottom: 10px; }
          .meta-row { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 2px; }
          hr { border: none; border-top: 1px dashed #999; margin: 8px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          td { padding: 3px 0; }
          .total-row td { border-top: 1px dashed #999; font-weight: bold; font-size: 13px; padding-top: 6px; }
          .footer { text-align: center; font-size: 10px; color: #666; margin-top: 14px; }
          @media print { body { width: auto; } }
        </style>
      </head>
      <body>
        <h1>CLEAR GATES HOTEL</h1>
        <div class="subtitle">${escapeHtml(title)}</div>
        <hr />
        ${metaRows}
        <hr />
        <table>${rows}
          <tr class="total-row"><td>TOTAL</td><td style="text-align:right;">${escapeHtml(total)}</td></tr>
        </table>
        <hr />
        <div class="footer">${escapeHtml(subtitle || "")}<br/>${escapeHtml(footer || "Thank you")}</div>
        <script>window.onload = () => { window.print(); }<\/script>
      </body>
    </html>
  `);
  win.document.close();
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
