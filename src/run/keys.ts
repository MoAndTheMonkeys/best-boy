export function keyOf(e: { key: string; code: string }): string {
  if (e.key.charCodeAt(0) > 127) {
    const physical = /^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(e.code);
    if (physical) return physical[1].toLowerCase();
  }
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}
