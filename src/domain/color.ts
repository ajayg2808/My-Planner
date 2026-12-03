const DARK_TEXT = '#2a1f17';
const LIGHT_TEXT = '#ffffff';

const CATEGORY_COLORS = [
  '#e59a7a', '#a8c77d', '#79bec4', '#b69ad1', '#e3b76d', '#8ca7d6',
  '#d98291', '#86ba9d', '#c4a18c', '#8fb6b0', '#d2a4bb', '#a4add2',
];

export function suggestCategoryColor(existingColors: string[]): string {
  const used = new Set(existingColors.map((color) => {
    const value = color.trim().toLowerCase();
    return /^#[0-9a-f]{3}$/.test(value) ? `#${[...value.slice(1)].map((digit) => digit + digit).join('')}` : value;
  }));

  for (let offset = 0; offset <= 255; offset++) {
    for (const adjustment of offset === 0 ? [0] : [-offset, offset]) {
      for (const base of CATEGORY_COLORS) {
        const channels = [1, 3, 5].map((index) =>
          Math.max(0, Math.min(255, parseInt(base.slice(index, index + 2), 16) + adjustment)));
        const candidate = `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
        if (!used.has(candidate)) return candidate;
      }
    }
  }
  return CATEGORY_COLORS[0];
}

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

export function tentativeStripeLayout(width: number, height: number): { count: number; fill: number; gap: number } {
  const span = Math.hypot(width, height);
  const targetFill = 3;
  const targetGap = targetFill / 3;
  const count = Math.max(2, Math.floor((span + targetGap) / (targetFill + targetGap)));
  const fill = span / (count + (count - 1) / 3);
  return { count, fill, gap: fill / 3 };
}

export function tentativeEntryStyle(color: string, half = false, secondaryColor?: string, width = 32, height = 28): { background: string; color: string; textShadow: string } {
  const { count } = tentativeStripeLayout(half ? width / 2 : width, half ? height / 2 : height);
  const direction = `${180 - Math.atan2(height, width) * 180 / Math.PI}deg`;
  const limit = half ? 50 : 100;
  const unit = limit / (count * 4 - 1);
  const stops: string[] = [];
  for (let index = 0; index < count; index++) {
    const start = index * 4 * unit;
    const end = index === count - 1 ? limit : start + 3 * unit;
    stops.push(`${index % 2 && secondaryColor ? secondaryColor : color} ${start}% ${end}%`);
    if (index < count - 1) stops.push(`transparent ${end}% ${(index + 1) * 4 * unit}%`);
  }
  const stripes = `linear-gradient(${direction}, ${stops.join(', ')})`;
  return {
    background: half ? `linear-gradient(${direction}, transparent 50%, var(--bg-sunken) 50%), ${stripes}` : stripes,
    color: 'var(--text)',
    textShadow: '0 0 2px var(--bg), 0 0 2px var(--bg)',
  };
}
