/**
 * Watches public/ and publishes `public:changed` on the bus, so open tabs
 * reload after a change to the stylesheet or the browser script. Changes to
 * src/ and scripts/ restart the server through the supervisor instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import { bus } from './core/bus';
import { PUBLIC_DIR } from './core/paths';

const IGNORED = /(^|\/)(\.[^/]*|.*~|.*\.swp|.*\.tmp)$/;

export function startWatcher(): void {
  if (!fs.existsSync(PUBLIC_DIR)) return;
  const pending = new Set<string>();
  let timer: NodeJS.Timeout | null = null;
  fs.watch(PUBLIC_DIR, { recursive: true }, (_event, filename) => {
    if (!filename) return;
    const rel = path.posix.join('public', filename.toString().split(path.sep).join('/'));
    if (IGNORED.test(rel)) return;
    pending.add(rel);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const paths = [...pending];
      pending.clear();
      bus.emit('public:changed', { paths });
    }, 150);
  });
}
