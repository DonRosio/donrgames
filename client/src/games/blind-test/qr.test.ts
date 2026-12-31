import { describe, expect, it } from 'vitest';
import { qrCode } from './qr.ts';

// Rows of the same code made by another implementation (python-qrcode), in hexadecimal.
const REFERENCE = [
  '1fc7af7f 104bf941 1757825d 1754785d 17580f5d 105f2041 1fd5557f 00114300',
  '17c03e7c 18b3ced1 0c4bf950 19aea1ca 1a56782c 17a70ff1 13783c3c 039b4532',
  '10472a2c 1a36ff75 147ae8f4 15bc80b2 165d69f7 001a3f1f 1fcb375c 105a6312',
  '175429f4 1759fe0f 17587bfe 1044958a 1fde0e04',
].join(' ');

describe('qrCode', () => {
  it('draws the same code as an independent implementation', () => {
    const rows = qrCode('https://jeux.example.com/join/ABC123').map((row) =>
      parseInt(row.map((dark) => (dark ? '1' : '0')).join(''), 2)
        .toString(16)
        .padStart(8, '0'),
    );
    expect(rows.join(' ')).toBe(REFERENCE);
  });

  it('grows with the text, and refuses one that is too long', () => {
    expect(qrCode('A')).toHaveLength(21);
    expect(qrCode('x'.repeat(62))).toHaveLength(33);
    expect(qrCode('x'.repeat(106))).toHaveLength(41);
    expect(() => qrCode('x'.repeat(107))).toThrow();
  });
});
