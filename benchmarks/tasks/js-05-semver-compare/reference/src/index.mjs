export function parseSemver(str) {
  const m = String(str).trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!m) throw new Error(`Invalid semver: ${str}`);
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
  };
}
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (const k of ['major', 'minor', 'patch']) {
    if (pa[k] !== pb[k]) return pa[k] < pb[k] ? -1 : 1;
  }
  const ra = pa.prerelease;
  const rb = pb.prerelease;
  if (ra.length === 0 && rb.length === 0) return 0;
  if (ra.length === 0) return 1;
  if (rb.length === 0) return -1;
  for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
    if (i >= ra.length) return -1;
    if (i >= rb.length) return 1;
    const ia = /^\d+$/.test(ra[i]) ? Number(ra[i]) : ra[i];
    const ib = /^\d+$/.test(rb[i]) ? Number(rb[i]) : rb[i];
    if (ia !== ib) return ia < ib ? -1 : 1;
  }
  return 0;
}
