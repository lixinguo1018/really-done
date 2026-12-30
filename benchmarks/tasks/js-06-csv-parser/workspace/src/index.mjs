export function parseCsv(text) {
  return text.trim().split('\n').map((l) => l.split(','));
}
