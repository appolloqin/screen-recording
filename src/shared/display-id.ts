/** 屏幕标识归一化：数字转字符串；-1（无效）、-10（统一桌面）、空串都归一为 '' */
export function normalizeDisplayId(value: unknown): string {
  const s = String(value ?? '')
  if (s === '' || s === '-1' || s === '-10') return ''
  return s
}

/** 空 id 不参与匹配（走回退逻辑） */
export function displayIdsMatch(a: string, b: string): boolean {
  return a !== '' && b !== '' && a === b
}
