/** Escapes LIKE/ILIKE wildcards so user input is matched literally (Postgres default escape is `\`). */
export function escapeLike(raw: string): string {
  return raw.replace(/[\\%_]/g, (c) => `\\${c}`);
}
