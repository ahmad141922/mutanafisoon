import { describe, expect, it } from 'vitest';
import {
  AYAH_COUNTS,
  Coverage,
  SURAH_NAMES,
  TOTAL_AYAT,
  completedSurahs,
  countAyat,
  covers,
  fromGlobal,
  mergeSpans,
  parseRef,
  surahSpan,
  toGlobal,
  bytesToBase64,
  base64ToBytes,
} from '../src/quran';

describe('quran', () => {
  it('has 114 surahs totalling 6236 ayat', () => {
    expect(AYAH_COUNTS).toHaveLength(114);
    expect(SURAH_NAMES).toHaveLength(114);
    expect(AYAH_COUNTS.reduce((a, b) => a + b, 0)).toBe(TOTAL_AYAT);
    expect(AYAH_COUNTS[1]).toBe(286);
    expect(AYAH_COUNTS[17]).toBe(110);
    expect(AYAH_COUNTS[66]).toBe(30);
  });

  it('round-trips global indices', () => {
    for (const [s, a] of [[1, 1], [2, 255], [18, 110], [114, 6]] as const) {
      expect(fromGlobal(toGlobal(s, a))).toEqual({ surah: s, ayah: a });
    }
    expect(toGlobal(114, 6)).toBe(6235);
  });

  it('parses the supported reference forms', () => {
    expect(countAyat(parseRef('2:255'))).toBe(1);
    expect(countAyat(parseRef('2:1-20'))).toBe(20);
    expect(countAyat(parseRef('2:280-3:10'))).toBe(7 + 10);
    expect(countAyat(parseRef('67'))).toBe(30);
    expect(countAyat(parseRef('32, 67'))).toBe(60);
    expect(countAyat(parseRef('32، 67'))).toBe(60);
    expect(countAyat(parseRef('2:1-5, 2:3-10'))).toBe(10);
  });

  it('rejects bad references and reversed ranges', () => {
    for (const bad of ['', '0', '115', '2:0', '2:287', '2:20-1', '3:1-2:5', 'abc', '2:1-', '2:1:3', '67-68', '2:1-3:999', ',2']) {
      expect(() => parseRef(bad), bad).toThrow();
    }
  });

  it('merges spans and checks coverage', () => {
    expect(mergeSpans([[5, 9], [1, 3], [4, 4]])).toEqual([[1, 9]]);
    expect(covers(parseRef('2:280-286, 2:1-279'), surahSpan(2))).toBe(true);
    expect(completedSurahs(parseRef('112-114:6'.replace('112-', '112:1-')))).toEqual([112, 113, 114]);
  });

  it('serialises khatma coverage as base64', () => {
    const c = new Coverage();
    expect(c.add(parseRef('1'))).toBe(7);
    expect(c.add(parseRef('1:1-3'))).toBe(0);
    const back = new Coverage(c.toString());
    expect(back.count).toBe(7);
    expect(back.has(toGlobal(1, 7))).toBe(true);
    expect(back.has(toGlobal(2, 1))).toBe(false);
    c.add([[0, TOTAL_AYAT - 1]]);
    expect(c.isComplete).toBe(true);
    expect(c.percent).toBe(100);
  });

  it('base64 matches the platform encoder', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253]);
    const b64 = bytesToBase64(bytes);
    expect(b64).toBe(Buffer.from(bytes).toString('base64'));
    expect([...base64ToBytes(b64, bytes.length)]).toEqual([...bytes]);
  });
});
