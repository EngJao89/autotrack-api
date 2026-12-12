/**
 * Cursor estável para paginação keyset (createdAt DESC, id DESC).
 * Codifica/decodifica sem perder itens nem duplicar entre páginas.
 */

export type NotificationCursor = {
  createdAt: Date;
  id: string;
};

export function encodeNotificationCursor(cursor: NotificationCursor): string {
  const raw = `${cursor.createdAt.toISOString()}|${cursor.id}`;
  return Buffer.from(raw, 'utf8').toString('base64url');
}

export function decodeNotificationCursor(
  value: string,
): NotificationCursor | null {
  try {
    const raw = Buffer.from(value, 'base64url').toString('utf8');
    const sep = raw.indexOf('|');
    if (sep <= 0) return null;
    const iso = raw.slice(0, sep);
    const id = raw.slice(sep + 1);
    if (!id) return null;
    const createdAt = new Date(iso);
    if (Number.isNaN(createdAt.getTime())) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}
