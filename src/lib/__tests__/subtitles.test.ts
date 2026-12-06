import { describe, expect, it } from 'vitest';
import { offsetCues, parseAss, parseSubtitleFile, parseVttSrt } from '../subtitles';

describe('parseVttSrt', () => {
  it('reads WebVTT with settings, ids and markup', () => {
    const vtt = `\uFEFFWEBVTT

NOTE a comment

1
00:00:01.000 --> 00:00:03.500 align:start position:0%
<i>Hello</i> &amp; welcome

00:01:02.000 --> 00:01:04.000
Second line`;
    const cues = parseVttSrt(vtt);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 1, end: 3.5, text: '<i>Hello</i> & welcome' });
    expect(cues[1].start).toBe(62);
  });

  it('reads SubRip with comma milliseconds and CRLF', () => {
    const srt = '1\r\n00:00:05,200 --> 00:00:07,000\r\nLine A\r\nLine B\r\n\r\n2\r\n00:00:08,000 --> 00:00:09,000\r\nNext';
    const cues = parseVttSrt(srt);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 5.2, end: 7, text: 'Line A\nLine B' });
  });

  it('accepts MM:SS timestamps and skips invalid ranges', () => {
    const cues = parseVttSrt('WEBVTT\n\n01:00.000 --> 01:02.000\nShort form\n\n00:10.000 --> 00:09.000\nBackwards');
    expect(cues).toHaveLength(1);
    expect(cues[0].start).toBe(60);
  });
});

describe('parseAss', () => {
  const ass = `[Script Info]
Title: Test

[V4+ Styles]
Format: Name, Fontname
Style: Default,Arial

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:03.50,Default,,0,0,0,,{\\an8}Hello, world\\Nsecond line
Comment: 0,0:00:04.00,0:00:05.00,Default,,0,0,0,,ignored
Dialogue: 0,0:01:02.10,0:01:04.00,Default,,0,0,0,,{\\p1}m 0 0 l 10 10{\\p0}
Dialogue: 0,0:00:10.00,0:00:12.00,Default,,0,0,0,,Later cue`;

  it('keeps commas in text, converts line breaks and strips override tags', () => {
    const cues = parseAss(ass);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 1, end: 3.5, text: 'Hello, world\nsecond line' });
  });

  it('ignores comments and vector drawings', () => {
    expect(parseAss(ass).some((c) => c.text.includes('ignored') || c.text.includes('m 0 0'))).toBe(false);
  });
});

describe('parseSubtitleFile', () => {
  it('detects the format from the content', () => {
    expect(parseSubtitleFile('[Script Info]\n[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,Hi')).toHaveLength(1);
    expect(parseSubtitleFile('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi')).toHaveLength(1);
    expect(parseSubtitleFile('')).toEqual([]);
  });
});

describe('offsetCues', () => {
  it('shifts cues and clamps at zero', () => {
    const out = offsetCues([{ start: 2, end: 4, text: 'a' }, { start: 0.5, end: 1, text: 'b' }], 1.5);
    expect(out).toEqual([{ start: 0.5, end: 2.5, text: 'a' }]);
  });
});
