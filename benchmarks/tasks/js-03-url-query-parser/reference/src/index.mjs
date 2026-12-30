const decode = (s) => decodeURIComponent(s.replace(/\+/g, ' '));
export function parseQuery(qs) {
  const out = {};
  const clean = (qs ?? '').startsWith('?') ? qs.slice(1) : (qs ?? '');
  if (!clean) return out;
  for (const part of clean.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const k = decode(eq === -1 ? part : part.slice(0, eq));
    const v = eq === -1 ? '' : decode(part.slice(eq + 1));
    if (k in out) {
      out[k] = Array.isArray(out[k]) ? [...out[k], v] : [out[k], v];
    } else {
      out[k] = v;
    }
  }
  return out;
}
export function stringifyQuery(obj) {
  const parts = [];
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (v === undefined) continue;
    const vals = Array.isArray(v) ? v : [v];
    for (const item of vals) {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(item))}`);
    }
  }
  return parts.join('&');
}
