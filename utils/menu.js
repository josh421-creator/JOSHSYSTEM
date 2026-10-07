export function panel(title, rows, footer = "!help · Josh System") {
 return ["*JOSH SYSTEM* / " + title.toUpperCase(), "━━━━━━━━━━━━━━━━━━━━", ...rows,
  "━━━━━━━━━━━━━━━━━━━━", footer].join("\n");
}
export const clean = value => String(value || "").replace(/[*_~\x60\r\n]/g, "").slice(0, 80);
