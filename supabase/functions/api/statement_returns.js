export async function getStatementReturns(query, { clientId, barnId }) {
  const result = await query(
    `select ri.return_date as sort_at,
            (ri.return_date at time zone 'Africa/Cairo')::date::text as date,
            (i.created_at at time zone 'Africa/Cairo')::date::text as invoice_date,
            i.id as invoice_id, ri.invoice_item_id, ri.returned_quantity,
            ii.product_name, ii.unit_price, b.name as barn_name,
            coalesce((select sum(line.total_price) from invoice_items line where line.invoice_id = i.id), 0)
              - greatest(coalesce(i.discount_amount, 0), 0) as net_subtotal
     from return_documents rd
     join return_items ri on ri.return_document_id = rd.id
     join invoices i on i.id = rd.invoice_id
     left join invoice_items ii on ii.id = ri.invoice_item_id
     left join barns b on b.id = rd.barn_id
     where ($1::bigint is null or i.client_id = $1)
       and ($2::bigint is null or i.barn_id = $2)
       and coalesce(i.invoice_lifecycle, 'active') != 'cancelled'
     order by ri.return_date, ri.id`,
    [clientId ?? null, barnId ?? null],
  )
  return result.rows
}

const round = (amount) => Math.round(amount * 10000) / 10000

export function addReturnsToStatement(statement, returns, { from, to, openingIncludesNetInvoices = true } = {}) {
  if (!returns.length) return statement

  const invoiceRows = new Map(statement.rows
    .filter(row => row.type === 'invoice')
    .map(row => [String(row.invoice_id), { ...row, items: row.items?.map(item => ({ ...item })) }]))
  const subtotals = new Map()
  const returnRows = []
  let opening = Number(statement.opening_balance)

  // Unwind each return from the current subtotal so discounts are applied at each step.
  for (const item of [...returns].reverse()) {
    const invoiceId = String(item.invoice_id)
    const quantity = Number(item.returned_quantity)
    const unitPrice = item.unit_price == null ? null : Number(item.unit_price)
    const lineAmount = round(quantity * (unitPrice ?? 0))
    const after = subtotals.get(invoiceId) ?? Number(item.net_subtotal)
    const before = round(after + lineAmount)
    subtotals.set(invoiceId, before)
    const credit = round(Math.max(0, before) - Math.max(0, after))
    const invoice = invoiceRows.get(invoiceId)
    if (invoice) {
      invoice.amount = round(Number(invoice.amount) + credit)
      const line = invoice.items?.find(line => String(line.id) === String(item.invoice_item_id))
      if (line) {
        line.quantity = round(Number(line.quantity) + quantity)
        line.total_price = round(Number(line.total_price) + lineAmount)
      }
    } else if (openingIncludesNetInvoices && from && item.invoice_date < from && item.date >= from) {
      opening = round(opening + credit)
    }

    if ((from && item.date < from) || (to && item.date > to)) continue
    returnRows.push({
      date: item.date,
      sort_at: new Date(item.sort_at).toISOString(),
      type: 'return',
      description: [item.product_name, `فاتورة #${invoiceId}`].filter(Boolean).join(' — '),
      invoice_id: Number(invoiceId),
      barn_name: item.barn_name,
      quantity,
      unit_price: unitPrice,
      direction: 'credit',
      amount: credit,
    })
  }

  const rows = [
    ...statement.rows.map(row => row.type === 'invoice' ? invoiceRows.get(String(row.invoice_id)) : row),
    ...returnRows.reverse(),
  ]
  rows.sort((a, b) => new Date(a.sort_at || a.date).getTime() - new Date(b.sort_at || b.date).getTime())

  let balance = opening
  const balancedRows = rows.map((row, index) => {
    const sign = row.direction === 'debit' ? 1 : row.direction === 'credit' ? -1 : 0
    balance = round(balance + sign * Number(row.amount))
    return { ...row, id: index + 1, running_balance: balance }
  })
  return { ...statement, opening_balance: opening, rows: balancedRows, closing_balance: balance }
}
