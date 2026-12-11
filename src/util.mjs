// Small DOM and number helpers shared by every module.
export const $ = (id) => document.getElementById(id);
export const svgNS = "http://www.w3.org/2000/svg";
export const clamp = (v, l, h) => Math.max(l, Math.min(h, v));

export function txt(tag, s) {
  const el = document.createElement(tag);
  el.textContent = s;
  return el;
}

export function svg(tag, attrs, parent) {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
}

/** Show a short status line under the editor. */
export function notice(message) {
  const el = $("notice");
  if (el) el.textContent = message;
}

/** Make a string safe to use as a download file name. */
export const safeName = (s, fallback = "clay-mug") =>
  String(s)
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 68) || fallback;

export function download(blob, name) {
  const link = document.createElement("a"),
    u = URL.createObjectURL(blob);
  link.href = u;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}
