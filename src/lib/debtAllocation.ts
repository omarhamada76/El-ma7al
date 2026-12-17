// Match PostgreSQL numeric(12,4); integer units avoid rounding away a remainder.
export function amountUnits(value: string): number | null {
  const normalized = value.trim().replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace('٫', '.')
  if (!/^\d+(\.\d{1,4})?$/.test(normalized)) return null
  const [whole, fraction = ''] = normalized.split('.')
  const units = Number(whole) * 10000 + Number(fraction.padEnd(4, '0'))
  return Number.isSafeInteger(units) && units <= 999999999999 ? units : null
}
export function unitsAmount(units: number): string {
  return (units / 10000).toFixed(4)
}
