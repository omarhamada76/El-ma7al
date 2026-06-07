const SCAN_SEP = '||'

export type ParsedScan =
  | { kind: 'batch'; batchId: number; rawToken?: string; isExplicit?: boolean; code?: string; expiryDate?: string | null }
  | { kind: 'bag'; bagInstanceId: number; rawToken?: string; isExplicit?: boolean }
  | {
      kind: 'product'
      code: string
      unitPrice: number | null
      productName: string | null
      batchId: number | null
      expiryDate: string | null
      rawToken?: string
    }

/** Remove invisible / direction marks often inserted by scanners or PDF paste. */
function stripInvisible(s: string): string {
  return s.replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, '')
}

/** When the string is not exactly `B123` (prefix/suffix), pick longest B… or G… token. */
function extractLongestBatchOrBagToken(t: string): ParsedScan | null {
  const b = [...t.matchAll(/B(\d+)/gi)].map((m) => ({
    kind: 'batch' as const,
    id: parseInt(m[1], 10),
    len: `B${m[1]}`.length,
  }))
  const g = [...t.matchAll(/G(\d+)/gi)].map((m) => ({
    kind: 'bag' as const,
    id: parseInt(m[1], 10),
    len: `G${m[1]}`.length,
  }))
  const all = [...b, ...g]
  if (all.length === 0) return null
  const best = all.reduce((a, x) => (x.len > a.len ? x : a))
  if (best.kind === 'batch') return { kind: 'batch', batchId: best.id, rawToken: t, isExplicit: true }
  return { kind: 'bag', bagInstanceId: best.id, rawToken: t, isExplicit: true }
}

/** Batch label / invoice scan: `B7` → batch id 7 */
export function getBatchBarcodeValue(batchId: number): string {
  // Use fixed 8-digit numeric token for maximum compatibility with scanners
  // that are configured for Code128 numeric payloads and length filters.
  return String(batchId).padStart(8, '0')
}

/** Bulk bag label scan: `G15` → bag_instances.id 15 */
export function getBagBarcodeValue(bagInstanceId: number): string {
  return `G${String(bagInstanceId).padStart(7, '0')}`
}

/** True if string is YYYY-MM-DD and within `days` days from today (inclusive of today as day 0). */
export function isExpiryWithinDays(expiryDate: string | null | undefined, days: number): boolean {
  if (!expiryDate || expiryDate === '9999-12-31') return false
  const d = /^\d{4}-\d{2}-\d{2}$/.test(expiryDate) ? new Date(expiryDate + 'T12:00:00') : new Date(expiryDate)
  if (Number.isNaN(d.getTime())) return false
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const exp = new Date(d)
  exp.setHours(0, 0, 0, 0)
  const diffMs = exp.getTime() - today.getTime()
  const diffDays = diffMs / (86400 * 1000)
  return diffDays >= 0 && diffDays <= days
}

interface ExtractedCompound {
  code: string
  expiryDate: string | null
}

/** Extract code and expiration date from compound printed label values. */
export function extractCompoundBarcode(s: string): ExtractedCompound | null {
  // 1. Check for MM-YYYY or MM/YYYY (e.g. "12-2026", "12/2026")
  const mmyyyy = /^B?(\d{1,8})[-\s_]+(\d{1,2})[-\s_/]+(\d{4})$/i.exec(s)
  if (mmyyyy) {
    const code = mmyyyy[1]
    const month = parseInt(mmyyyy[2], 10)
    const year = parseInt(mmyyyy[3], 10)
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(year, month, 0).getDate()
      const expiryDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
      return { code, expiryDate }
    }
  }

  // 2. Check for YYYY-MM-DD or YYYY/MM/DD (e.g. "2026-12-31")
  const yyyymmdd = /^B?(\d{1,8})[-\s_]+(\d{4})[-\s_/]+(\d{1,2})[-\s_/]+(\d{1,2})$/i.exec(s)
  if (yyyymmdd) {
    const code = yyyymmdd[1]
    const year = yyyymmdd[2]
    const month = String(parseInt(yyyymmdd[3], 10)).padStart(2, '0')
    const day = String(parseInt(yyyymmdd[4], 10)).padStart(2, '0')
    return { code, expiryDate: `${year}-${month}-${day}` }
  }

  // 3. Check for MM-YY or MM/YY (e.g. "12-26")
  const mmyy = /^B?(\d{1,8})[-\s_]+(\d{1,2})[-\s_/]+(\d{2})$/i.exec(s)
  if (mmyy) {
    const code = mmyy[1]
    const month = parseInt(mmyy[2], 10)
    const yy = parseInt(mmyy[3], 10)
    if (month >= 1 && month <= 12) {
      const year = 2000 + yy
      const lastDay = new Date(year, month, 0).getDate()
      const expiryDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
      return { code, expiryDate }
    }
  }

  return null
}

export function parseScannedBarcode(raw: string): ParsedScan {
  const s = stripInvisible((raw || '').trim())
  if (!s) {
    return { kind: 'product', code: '', unitPrice: null, productName: null, batchId: null, expiryDate: null, rawToken: s }
  }

  // Check for compound code + expiry date first
  const compound = extractCompoundBarcode(s)
  if (compound) {
    const isBatchLike = s.toUpperCase().startsWith('B') || /^\d{1,8}/.test(compound.code)
    if (isBatchLike) {
      return {
        kind: 'batch',
        batchId: parseInt(compound.code, 10),
        code: compound.code,
        expiryDate: compound.expiryDate,
        rawToken: s,
        isExplicit: s.toUpperCase().startsWith('B'),
      }
    } else {
      return {
        kind: 'product',
        code: compound.code,
        unitPrice: null,
        productName: null,
        batchId: null,
        expiryDate: compound.expiryDate,
        rawToken: s,
      }
    }
  }

  const batchM = /^B(\d+)$/i.exec(s)
  if (batchM) {
    return { kind: 'batch', batchId: parseInt(batchM[1], 10), rawToken: s, isExplicit: true }
  }

  // Treat pure numeric codes (up to 8 digits) as potential Batch IDs (e.g. "418" or "0056")
  const numericBatchM = /^\d{1,8}$/.exec(s)
  if (numericBatchM) {
    return { kind: 'batch', batchId: parseInt(numericBatchM[0], 10), rawToken: s, isExplicit: false }
  }

  const bagM = /^G(\d+)$/i.exec(s)
  if (bagM) {
    return { kind: 'bag', bagInstanceId: parseInt(bagM[1], 10), rawToken: s, isExplicit: true }
  }

  // Prefix/suffix junk (no pipe composite): e.g. "]C1B47" or "scanB47end"
  if (!s.includes('|') && !s.includes(SCAN_SEP)) {
    const loose = extractLongestBatchOrBagToken(s)
    if (loose) return loose
  }

  const useDouble = s.includes(SCAN_SEP)
  const parts = useDouble ? s.split(SCAN_SEP) : s.split('|')

  const code = parts[0]?.trim() ?? ''
  const price = parts.length >= 2 ? parseFloat(parts[1].trim()) : NaN
  const unitPrice = Number.isFinite(price) ? price : null
  const productName = parts.length >= 3 ? parts[2].trim() || null : null
  const batchId = parts.length >= 4 ? (parseInt(parts[3].trim(), 10) || null) : null
  const expiryDate = parts.length >= 5 ? parts[4].trim() || null : null

  return { kind: 'product', code, unitPrice, productName, batchId, expiryDate, rawToken: s }
}
