import { createHash } from 'node:crypto';

/**
 * A UUID (RFC 9562 version 5 layout) derived from a student and an ID chosen by the
 * caller. The same pair always gives the same UUID, so importing a file twice is
 * recognised; different students can never collide or probe each other's IDs.
 */
export function deriveId(studentId: string, externalId: string): string {
  const bytes = createHash('sha256').update(`${studentId}\u0000${externalId}`).digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
