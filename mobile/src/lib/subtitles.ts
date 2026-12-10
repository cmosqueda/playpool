export interface SubCue {
  start: number;
  end: number;
  text: string;
}

const MAX_CUES = 6000;

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Strips markup but keeps line breaks. Handles WebVTT/SRT tags and ASS/SSA override codes. */
function cleanText(raw: string): string {
  return decodeEntities(
    raw
      .replace(/\{[^}]*\}/g, '')
      .replace(/<(?!\/?(?:i|b|u)\b)[^>]*>/gi, '')
      .replace(/\\N/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\h/g, ' ')
      .replace(/\r/g, '')
  ).trim();
}

/** "1:02:03.45", "02:03,450", "00:00:01.5" → seconds. */
function parseClock(value: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(value.trim());
  if (!m) return NaN;
  const hours = m[1] ? Number(m[1]) : 0;
  const frac = m[4] ? Number(`0.${m[4]}`) : 0;
  return hours * 3600 + Number(m[2]) * 60 + Number(m[3]) + frac;
}

/** WebVTT and SubRip. Tolerates BOMs, numeric cue ids, cue settings, NOTE/STYLE blocks and CRLF. */
export function parseVttSrt(body: string): SubCue[] {
  const cues: SubCue[] = [];
  const blocks = body.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n');
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1 || timeIdx > 2) continue;
    const [rawStart, rawEnd] = lines[timeIdx].split('-->');
    const start = parseClock((rawStart ?? '').trim().split(/\s+/)[0] ?? '');
    const end = parseClock((rawEnd ?? '').trim().split(/\s+/)[0] ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const text = cleanText(lines.slice(timeIdx + 1).join('\n'));
    if (text) cues.push({ start, end, text });
    if (cues.length >= MAX_CUES) break;
  }
  return cues;
}

/** Advanced SubStation Alpha (.ass / .ssa), the format most anime fansubs ship in. */
export function parseAss(body: string): SubCue[] {
  const lines = body.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let inEvents = false;
  let fields: string[] = [];
  const cues: SubCue[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\[events\]/i.test(trimmed)) {
      inEvents = true;
      continue;
    }
    if (/^\[.+\]$/.test(trimmed)) {
      inEvents = false;
      continue;
    }
    if (!inEvents) continue;

    if (/^format:/i.test(trimmed)) {
      fields = trimmed
        .slice(7)
        .split(',')
        .map((f) => f.trim().toLowerCase());
      continue;
    }
    if (!/^dialogue:/i.test(trimmed)) continue;

    const startIdx = fields.indexOf('start');
    const endIdx = fields.indexOf('end');
    const textIdx = fields.indexOf('text');
    if (startIdx < 0 || endIdx < 0 || textIdx < 0) continue;

    // Text is the last field and may itself contain commas.
    const parts = trimmed.slice(9).split(',');
    const start = parseClock(parts[startIdx] ?? '');
    const end = parseClock(parts[endIdx] ?? '');
    const rawText = parts.slice(textIdx).join(',');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    // Drawing commands (\p1) are vector shapes, not words.
    if (/\{[^}]*\\p[1-9]/.test(rawText)) continue;
    const text = cleanText(rawText);
    if (text) cues.push({ start, end, text });
    if (cues.length >= MAX_CUES) break;
  }

  return cues.sort((a, b) => a.start - b.start);
}

/** Detects the format from the content, so callers never depend on file extensions or MIME types. */
export function parseSubtitleFile(body: string): SubCue[] {
  if (!body) return [];
  const head = body.slice(0, 2000);
  const cues =
    /\[Script Info\]|\[Events\]|^\s*Dialogue:/im.test(head) || /\n\s*Dialogue:/i.test(body.slice(0, 20000))
      ? parseAss(body)
      : parseVttSrt(body);
  return cues.sort((a, b) => a.start - b.start);
}

export function offsetCues(cues: SubCue[], offsetSeconds: number): SubCue[] {
  if (!offsetSeconds) return cues;
  return cues
    .map((c) => ({ ...c, start: c.start - offsetSeconds, end: c.end - offsetSeconds }))
    .filter((c) => c.end > 0)
    .map((c) => (c.start < 0 ? { ...c, start: 0 } : c));
}
