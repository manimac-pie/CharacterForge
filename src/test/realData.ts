/* Test helper: loads real 5etools data, caching files on disk (./.cache/data) so tests stay fast. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULT_DATA_URL, type GameData, loadGameData } from '../data/loader';

const CACHE = join(process.cwd(), '.cache', 'data');
let cached: Promise<GameData> | undefined;

export function realData(): Promise<GameData> {
  if (cached) return cached;
  const origFetch = globalThis.fetch;
  const cachingFetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    const rel = url.replace(DEFAULT_DATA_URL, '');
    const file = join(CACHE, rel);
    if (existsSync(file)) return new Response(readFileSync(file), { status: 200 });
    const res = await origFetch(url);
    if (!res.ok) return res;
    const text = await res.text();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return new Response(text, { status: 200 });
  };
  globalThis.fetch = cachingFetch as typeof fetch;
  cached = loadGameData(DEFAULT_DATA_URL).finally(() => {
    globalThis.fetch = origFetch;
  });
  return cached;
}
