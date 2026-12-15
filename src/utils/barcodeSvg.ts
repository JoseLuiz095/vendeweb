// Tabela de padrões Code 128 (valores 0..106)
const CODE128_PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

const START_B = 104;
const STOP_CODE = 106;

/**
 * Codifica uma string ASCII imprimível (32..126) em barras Code 128B.
 */
export function encodeCode128B(rawText: string): string {
  const sanitized = (rawText || '000000')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 48) || '000000';

  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < sanitized.length; i += 1) {
    const code = sanitized.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  return codes.map((c) => CODE128_PATTERNS[c] || '').join('');
}

/**
 * Gera um SVG vetorial Code 128B pronto para impressão térmica ou tela.
 */
export function buildCode128Svg(text: string, options?: { height?: number; barWidth?: number; showText?: boolean }): string {
  const height = options?.height ?? 38;
  const barWidth = options?.barWidth ?? 1.5;
  const showText = options?.showText !== false;
  const pattern = encodeCode128B(text);

  let x = 4;
  const rects: string[] = [];
  for (let i = 0; i < pattern.length; i += 1) {
    const widthUnits = Number(pattern[i]);
    const w = widthUnits * barWidth;
    if (i % 2 === 0) {
      rects.push(`<rect x="${x.toFixed(2)}" y="2" width="${w.toFixed(2)}" height="${height}" fill="#000"/>`);
    }
    x += w;
  }

  const totalWidth = Math.ceil(x + 4);
  const totalHeight = showText ? height + 16 : height + 4;
  const escapedText = (text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" width="100%" height="${totalHeight}" role="img" aria-label="Código de barras ${escapedText}">${rects.join('')}${
    showText
      ? `<text x="${(totalWidth / 2).toFixed(1)}" y="${height + 13}" text-anchor="middle" font-family="monospace" font-size="10" fill="#000">${escapedText}</text>`
      : ''
  }</svg>`;
}
