import fs from 'node:fs';
import path from 'node:path';

export interface HfRowsResponse<T> {
  num_rows_total: number;
  rows: Array<{ row_idx: number; row: T }>;
}

export async function fetchHfDatasetRows<T>(options: {
  dataset: string;
  config?: string;
  split?: string;
  limit: number;
  pageSize?: number;
  cacheDir: string;
  noCache?: boolean;
}): Promise<T[]> {
  const { dataset, config = 'default', split = 'test', limit, pageSize = 50, cacheDir, noCache = false } = options;
  const safeName = `${dataset}__${config}__${split}__${limit}`.replace(/[^a-zA-Z0-9._-]/g, '_');
  const cacheFile = path.join(cacheDir, `${safeName}.json`);

  if (!noCache && fs.existsSync(cacheFile)) {
    return JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as T[];
  }

  const rows: T[] = [];
  let offset = 0;

  while (rows.length < limit) {
    const length = Math.min(pageSize, limit - rows.length);
    const url =
      `https://datasets-server.huggingface.co/rows` +
      `?dataset=${encodeURIComponent(dataset)}` +
      `&config=${encodeURIComponent(config)}` +
      `&split=${encodeURIComponent(split)}` +
      `&offset=${offset}&length=${length}`;

    const res = await fetch(url, {
      headers: { 'user-agent': 'really-done-public-benchmark' },
    });
    if (!res.ok) {
      throw new Error(`HuggingFace API ${res.status} for ${dataset}: ${await res.text()}`);
    }
    const data = (await res.json()) as HfRowsResponse<T>;
    if (!data.rows || data.rows.length === 0) break;

    for (const item of data.rows) {
      rows.push(item.row);
    }
    offset += data.rows.length;
    if (offset >= data.num_rows_total) break;
  }

  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(rows, null, 2) + '\n', 'utf8');
  return rows;
}
