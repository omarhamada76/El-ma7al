import { jsPDF } from 'jspdf'
import type { Product, ProductBatch } from '@/types/api'
import { formatNumber } from '@/lib/utils'

const SHOP_NAME = 'الصيدلية البيطرية'
const FONT = '"IBM Plex Sans Arabic", Tahoma, Arial, sans-serif'
const PAGE_WIDTH = 840
const PAGE_HEIGHT = 1188
const MARGIN = 48
const TABLE_WIDTH = PAGE_WIDTH - 2 * MARGIN
const ROW_HEIGHT = 40
const TABLE_TOP = 176
const ROWS_PER_PAGE = 22

export async function createInventoryPdfBlob(
  products: Product[],
  filterTitle: string,
  options: {
    warehouseName?: string
    warehouseStockMap?: Record<number, number>
    expiryFilter?: 'expiring' | 'expired'
    warehouseId?: number
    fetchBatches?: (id: number, warehouseId?: number) => Promise<ProductBatch[]>
  } = {}
): Promise<Blob> {
  const { expiryFilter, warehouseId, fetchBatches } = options
  // Older API versions return the earliest batch regardless of the expiry filter.
  if (expiryFilter && fetchBatches) {
    const today = new Date().toISOString().slice(0, 10)
    const matches = (date: string | null | undefined): date is string => {
      const day = date?.slice(0, 10)
      return !!day && day !== '9999-12-31'
        && (expiryFilter === 'expired' ? day < today : day >= today)
    }
    const needsBatches: Product[] = []
    for (const product of products) {
      if (product.report_expiry_date !== undefined) continue
      if (matches(product.nearest_expiry)) {
        product.report_expiry_date = product.nearest_expiry
      } else if (expiryFilter === 'expired') {
        product.report_expiry_date = matches(product.expiry_date) ? product.expiry_date : null
      } else {
        needsBatches.push(product)
      }
    }
    for (let i = 0; i < needsBatches.length; i += 8) {
      await Promise.all(needsBatches.slice(i, i + 8).map(async (product) => {
        const batches = await fetchBatches(product.id, warehouseId)
        product.report_expiry_date = batches
          .filter((batch) => Number(batch.unit_type === 'bulk' ? batch.kg_remaining : batch.quantity) > 0)
          .map((batch) => batch.expiry_date)
          .filter(matches)
          .sort()[0] ?? null
      }))
    }
  }

  await document.fonts.ready

  // Use the browser's Arabic shaping and rasterize only one print-resolution page at a time.
  const canvas = document.createElement('canvas')
  canvas.width = PAGE_WIDTH * 3
  canvas.height = PAGE_HEIGHT * 3
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Could not initialize inventory PDF canvas')
  const ctx = context
  ctx.scale(3, 3)
  ctx.textBaseline = 'middle'

  function drawText(
    value: string, x: number, y: number, width: number, size: number,
    { color = '#1e293b', bold = false, align = 'center', direction = 'rtl' }:
    { color?: string; bold?: boolean; align?: CanvasTextAlign; direction?: CanvasDirection } = {},
  ) {
    ctx.font = `${bold ? 700 : 400} ${size}px ${FONT}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.direction = direction
    ctx.fillText(value, x, y, width)
  }

  const columns = [
    { label: '#', width: 48 },
    { label: 'المنتج', width: 332, align: 'right' as const },
    { label: 'الفئة', width: 116 },
    { label: 'أقرب تاريخ انتهاء', width: 136 },
    { label: 'المخزون', width: 112 },
  ]
  const date = new Date().toLocaleDateString('ar-EG', {
    year: 'numeric', month: 'long', day: 'numeric',
  })
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const pageCount = Math.max(1, Math.ceil(products.length / ROWS_PER_PAGE))

  function drawRow(values: string[], y: number, background: string, header = false) {
    ctx.fillStyle = background
    ctx.fillRect(MARGIN, y, TABLE_WIDTH, ROW_HEIGHT)
    let right = PAGE_WIDTH - MARGIN
    columns.forEach(({ width, align }, index) => {
      ctx.strokeStyle = '#dbe2ea'
      ctx.strokeRect(right - width, y, width, ROW_HEIGHT)
      drawText(values[index], align ? right - 12 : right - width / 2, y + ROW_HEIGHT / 2, width - 20, 17, {
        align,
        bold: header,
        direction: !header && index === 3 ? 'ltr' : 'rtl',
      })
      right -= width
    })
  }

  for (let page = 0; page < pageCount; page++) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT)
    drawText(SHOP_NAME, PAGE_WIDTH / 2, 56, TABLE_WIDTH, 32, { bold: true })
    drawText(filterTitle, PAGE_WIDTH / 2, 99, TABLE_WIDTH, 24, { bold: true })
    drawText(`تاريخ التقرير: ${date}`, PAGE_WIDTH - MARGIN, 145, TABLE_WIDTH / 2, 16, { align: 'right' })
    if (options.warehouseName) {
      drawText(`المخزن: ${options.warehouseName}`, MARGIN, 145, TABLE_WIDTH / 2 - 12, 16, { align: 'left' })
    }

    drawRow(columns.map(({ label }) => label), TABLE_TOP, '#e9eef4', true)
    const start = page * ROWS_PER_PAGE
    products.slice(start, start + ROWS_PER_PAGE).forEach((product, index) => {
      const stock = options.warehouseName && options.warehouseStockMap
        ? (options.warehouseStockMap[product.id] ?? 0)
        : (product.batch_total_quantity ?? 0)
      const bulk = product.unit_type === 'bulk'
      const values = [String(start + index + 1), product.name, product.category || '—']
      const expiry = options.expiryFilter
        ? product.report_expiry_date
        : product.nearest_expiry ?? product.report_expiry_date ?? product.expiry_date
      const expiryDay = expiry?.slice(0, 10)
      values.push(expiryDay && expiryDay !== '9999-12-31' ? expiryDay.split('-').reverse().join('/') : '—')
      values.push(`${formatNumber(Number(stock), bulk ? 2 : 0)} ${bulk ? 'كجم' : 'قطعة'}`)
      drawRow(values, TABLE_TOP + (index + 1) * ROW_HEIGHT, index % 2 ? '#f4f7fa' : '#ffffff')
    })

    if (!products.length) {
      drawText('لا توجد منتجات مطابقة للبحث', PAGE_WIDTH / 2, TABLE_TOP + 68, TABLE_WIDTH, 18)
    }
    drawText('تقرير إداري — سرّي وللاستخدام الداخلي فقط', PAGE_WIDTH - MARGIN, 1136, TABLE_WIDTH - 130, 15, { align: 'right' })
    drawText(`${page + 1} / ${pageCount}`, MARGIN, 1136, 120, 15, { align: 'left', direction: 'ltr' })

    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not encode inventory PDF page')), 'image/png')
    })
    if (page > 0) pdf.addPage()
    pdf.addImage(new Uint8Array(await png.arrayBuffer()), 'PNG', 0, 0, 210, 297)
  }
  return pdf.output('blob')
}
