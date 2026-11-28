import { describe, expect, it } from 'vitest';
import { SAMPLE_COURSES } from '../../data/samplePgns';
import { parsePgnText } from '../pgnParser';

describe('pgnParser', () => {
  it('parses all preloaded sample PGN courses without warnings', () => {
    for (const sample of SAMPLE_COURSES) {
      const result = parsePgnText(sample.pgn);
      expect(result.warnings).toEqual([]);
      expect(result.chapters.length).toBeGreaterThanOrEqual(2);
      expect(result.totalLines).toBeGreaterThanOrEqual(result.chapters.length);
    }

    // Italian has 3 chapters, each with 1 main line + 1 variation = 6 lines total
    const italian = parsePgnText(SAMPLE_COURSES[0].pgn);
    expect(italian.chapters.length).toBe(3);
    expect(italian.totalLines).toBe(6);
    expect(italian.chapters[0].title).toBe('Cap. 1: Giuoco Piano — Ruptura c3 y d4');
    expect(italian.chapters[0].lines[0].isMainLine).toBe(true);
    expect(italian.chapters[0].lines[1].isMainLine).toBe(false);
    expect(italian.chapters[0].lines[1].branchLabel).toContain('4...d6');

    // Check Lichess [%cal] arrows & comments extracted cleanly
    const bc4Move = italian.chapters[0].lines[0].moves[4]; // 3. Bc4!
    expect(bc4Move.san).toBe('Bc4');
    expect(bc4Move.nags).toContain('!');
    expect(bc4Move.arrows).toHaveLength(1);
    expect(bc4Move.arrows[0].startSquare).toBe('c4');
    expect(bc4Move.arrows[0].endSquare).toBe('f7');
    expect(bc4Move.comment).not.toContain('[%cal');
    expect(bc4Move.comment).toContain('f7');
  });

  it('handles nested variations, empty headers, CRLF, BOM, numeric NAGs, and 0-0 castling', () => {
    const complexPgn =
      '\uFEFF[Event ""]\r\n' +
      '[Site "?"]\r\n' +
      '[White "Kasparov"]\r\n' +
      '[Black "Karpov"]\r\n\r\n' +
      '1. e4 $1 { [%clk 0:05:00] [%eval +0.25] [%csl Ge4,Yd5] Gran jugada\r\n' +
      'con comentario multilinea. } 1... e5 (1... c5 2. Nf3 d6 (2... Nc6 3. Bb5!?) 3. d4) ' +
      '2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. 0-0 Be7 *\r\n\r\n' +
      '[Event "Estudio Lichess: Final de Torres"]\r\n' +
      '[SetUp "1"]\r\n' +
      '[FEN "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1"]\r\n\r\n' +
      '; Comentario con punto y coma\r\n' +
      '1. e3! Ke4 2. Ke2 1-0';

    const result = parsePgnText(complexPgn);
    expect(result.warnings).toEqual([]);
    expect(result.chapters).toHaveLength(2);

    // Chapter 1: 1...c5 2.Nf3 d6 3.d4 (5 plies < 6) and 2...Nc6 3.Bb5!? (2 plies < 6)
    // are saved as non-SRS sub-variations for the ChessBase PGN viewer!
    const ch1 = result.chapters[0];
    expect(ch1.title).toBe('Kasparov vs Karpov');
    expect(ch1.lines).toHaveLength(1);
    expect(ch1.subVariations).toHaveLength(2);
    expect(ch1.moveTree.children.length).toBeGreaterThan(0);
    expect(ch1.lines[0].moves[0].nags).toContain('!');
    expect(ch1.lines[0].moves[0].highlights).toHaveLength(2);
    expect(ch1.lines[0].moves[0].comment).toContain('Gran jugada');
    expect(ch1.lines[0].moves[0].comment).not.toContain('[%clk');
    expect(ch1.lines[0].moves[8].san).toBe('O-O');

    // Chapter 2: custom FEN + Lichess study title extraction
    const ch2 = result.chapters[1];
    expect(ch2.title).toBe('Final de Torres');
    expect(ch2.startFen).toBe('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1');
    expect(ch2.lines).toHaveLength(1);
    expect(ch2.lines[0].moves).toHaveLength(3);
    expect(ch2.lines[0].moves[0].san).toBe('e3');
    expect(ch2.lines[0].moves[0].nags).toContain('!');
  });

  it('classifies >=3 moves/side different from main line as SRS variants and <3 as viewer-only sub-variations', () => {
    const singleGameWithShortAndLongVariants = `
[Event "?"]
[White "?"]
[Black "?"]

1. e4 c6 2. d4 d5 3. e5 Bf5 (3... c5) (3... e6 4. Nf3 c5) 4. Nf3 e6 5. Be2 c5
(5... Nd7 6. O-O Ne7 7. Nbd2 h6 8. c3)
(5... Ne7 6. O-O c5 7. dxc5 Nec6 8. c4)
6. Be3 cxd4 7. Nxd4 Ne7 *`;

    const result = parsePgnText(singleGameWithShortAndLongVariants, {
      fallbackTitle: 'Defensa Caro-Kann',
    });

    expect(result.warnings).toEqual([]);
    // Strictly ONE chapter
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].title).toBe('Defensa Caro-Kann');
    // Main line + 2 deep variants (>= 6 plies differing from main line) = 3 SRS lines
    expect(result.chapters[0].lines).toHaveLength(3);
    // The 2 short branches (< 6 plies differing from main line) are preserved as non-SRS sub-variations!
    expect(result.chapters[0].subVariations).toHaveLength(2);
    expect(result.totalSubVariations).toBe(2);
    expect(result.chapters[0].lines[0].isMainLine).toBe(true);
    expect(result.chapters[0].lines[0].branchLabel).toBe('Línea principal');
    expect(result.chapters[0].lines.slice(1).every((l) => !l.isMainLine)).toBe(true);
  });
});
