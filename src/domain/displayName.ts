export const MAX_DISPLAY_NAME_LENGTH = 12;

export function truncateDisplayName(value: string): string {
  let result = '';
  for (const character of value) {
    if (result.length + character.length > MAX_DISPLAY_NAME_LENGTH) break;
    result += character;
  }
  return result;
}