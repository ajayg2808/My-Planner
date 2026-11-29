const DARK_TEXT = '#2a1f17';
const LIGHT_TEXT = '#ffffff';

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number | undefined {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return undefined;
  const digits = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
  const [r, g, b] = [0, 2, 4].map((index) => channel(parseInt(digits.slice(index, index + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Picks the text colour with the better contrast on a hex background; non-hex values fall back to white. */
export function readableTextColor(background: string): string {
  const lum = luminance(background);
  if (lum === undefined) return LIGHT_TEXT;
  const darkContrast = (lum + 0.05) / (luminance(DARK_TEXT) as number + 0.05);
  const lightContrast = 1.05 / (lum + 0.05);
  return darkContrast >= lightContrast ? DARK_TEXT : LIGHT_TEXT;
}

/** Inline text style for a coloured cell; dark text drops the light-text shadow. */
export function entryTextStyle(background: string): { color: string; textShadow?: string } {
  const color = readableTextColor(background);
  return color === LIGHT_TEXT ? { color } : { color, textShadow: 'none' };
}
