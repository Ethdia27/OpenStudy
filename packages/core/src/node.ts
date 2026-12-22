import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { SnapshotStorage } from './storage.js';

/**
 * Saves records to one JSON file. For single-process tools and prototypes.
 *
 * The file is readable only by the current user and is replaced atomically, so a
 * crash cannot leave it half written. It is not encrypted.
 */
export class JsonFileStorage extends SnapshotStorage {
  constructor(path: string) {
    super({
      async read() {
        try {
          return await readFile(path, 'utf8');
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
          throw error;
        }
      },
      async write(text) {
        await mkdir(dirname(path), { recursive: true });
        const temporary = `${path}.${randomUUID()}.tmp`;
        try {
          await writeFile(temporary, text, { mode: 0o600 });
          await rename(temporary, path);
        } catch (error) {
          await rm(temporary, { force: true });
          throw error;
        }
      },
    });
  }
}
