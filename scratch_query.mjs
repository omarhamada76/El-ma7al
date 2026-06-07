import 'dotenv/config'
import pg from 'pg'

const { Pool } = pg
const pool = new Pool({
  connectionString: process.env.DB_URL,
  ssl: { rejectUnauthorized: false },
})

async function main() {
  console.log('🔍 Searching ENTIRE database for 03/06/2026 records...\n')

  // DB timezone
  const tz = await pool.query('SHOW timezone')
  console.log(`⏰ Database timezone: ${tz.rows[0].TimeZone}\n`)

  // 1. ALL invoices on June 3rd (Cairo timezone)
  const invCairo = await pool.query(
    `SELECT i.id, i.created_at, 
            i.created_at::date AS utc_date,
            (i.created_at AT TIME ZONE 'Africa/Cairo')::date AS cairo_date,
            i.total_amount, i.client_id, i.barn_id, i.status,
            coalesce(i.invoice_lifecycle,'active') AS lifecycle,
            c.name AS client_name,
            b.name AS barn_name
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     LEFT JOIN barns b ON b.id = i.barn_id
     WHERE (i.created_at AT TIME ZONE 'Africa/Cairo')::date = '2026-06-03'::date
     ORDER BY i.created_at ASC`
  )
  console.log(`📋 Invoices with Cairo date = June 3 → ${invCairo.rows.length} rows:`)
  for (const r of invCairo.rows) {
    console.log(`  #${r.id} | raw: ${r.created_at} | UTC: ${r.utc_date} | Cairo: ${r.cairo_date} | total: ${r.total_amount} | client: ${r.client_name} (${r.client_id}) | barn: ${r.barn_name} (${r.barn_id}) | status: ${r.status} | lifecycle: ${r.lifecycle}`)
  }

  // 2. ALL invoices on June 3rd (UTC - the OLD broken filter)
  const invUtc = await pool.query(
    `SELECT i.id, i.created_at,
            i.created_at::date AS utc_date,
            (i.created_at AT TIME ZONE 'Africa/Cairo')::date AS cairo_date,
            i.total_amount, i.client_id, i.barn_id,
            coalesce(i.invoice_lifecycle,'active') AS lifecycle,
            c.name AS client_name
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.created_at::date = '2026-06-03'::date
     ORDER BY i.created_at ASC`
  )
  console.log(`\n📋 Invoices with UTC date = June 3 → ${invUtc.rows.length} rows:`)
  for (const r of invUtc.rows) {
    console.log(`  #${r.id} | raw: ${r.created_at} | UTC: ${r.utc_date} | Cairo: ${r.cairo_date} | total: ${r.total_amount} | client: ${r.client_name} (${r.client_id}) | lifecycle: ${r.lifecycle}`)
  }

  // 3. Invoices that DIFFER between UTC and Cairo date (the problematic ones)
  const drifted = await pool.query(
    `SELECT i.id, i.created_at,
            i.created_at::date AS utc_date,
            (i.created_at AT TIME ZONE 'Africa/Cairo')::date AS cairo_date,
            i.total_amount, i.client_id,
            c.name AS client_name,
            coalesce(i.invoice_lifecycle,'active') AS lifecycle
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.created_at::date != (i.created_at AT TIME ZONE 'Africa/Cairo')::date
       AND (i.created_at AT TIME ZONE 'Africa/Cairo')::date = '2026-06-03'::date
     ORDER BY i.created_at ASC`
  )
  console.log(`\n⚠️  Invoices where UTC≠Cairo date AND Cairo=June 3 (THE BUG) → ${drifted.rows.length} rows:`)
  for (const r of drifted.rows) {
    console.log(`  #${r.id} | raw: ${r.created_at} | UTC date: ${r.utc_date} | Cairo date: ${r.cairo_date} | client: ${r.client_name} | total: ${r.total_amount} | lifecycle: ${r.lifecycle}`)
  }

  // 4. Payments on June 3rd
  const payments = await pool.query(
    `SELECT p.id, p.payment_date, p.created_at, p.amount, p.payment_method,
            p.client_id, c.name AS client_name
     FROM payments p
     LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.payment_date::date = '2026-06-03'::date
     ORDER BY p.payment_date ASC`
  )
  console.log(`\n💰 Payments on June 3 → ${payments.rows.length} rows:`)
  for (const r of payments.rows) {
    console.log(`  #${r.id} | date: ${r.payment_date} | amount: ${r.amount} | method: ${r.payment_method} | client: ${r.client_name}`)
  }

  // 5. Find شنوده specifically
  const shenouda = await pool.query(`SELECT id, name FROM clients WHERE name LIKE '%شنوده%'`)
  if (shenouda.rows.length > 0) {
    const cid = shenouda.rows[0].id
    console.log(`\n\n${'='.repeat(80)}`)
    console.log(`🔍 شنوده (Client ID: ${cid}) - ALL invoices:`)
    console.log('─'.repeat(80))
    const allInv = await pool.query(
      `SELECT i.id, i.created_at, 
              i.created_at::date AS utc_date,
              (i.created_at AT TIME ZONE 'Africa/Cairo')::date AS cairo_date,
              i.total_amount, i.barn_id, b.name AS barn_name,
              coalesce(i.invoice_lifecycle,'active') AS lifecycle
       FROM invoices i
       LEFT JOIN barns b ON b.id = i.barn_id
       WHERE i.client_id = $1
         AND coalesce(i.invoice_lifecycle,'active') != 'cancelled'
       ORDER BY i.created_at ASC`,
      [cid]
    )
    for (const r of allInv.rows) {
      const flag = String(r.cairo_date) === '2026-06-03' ? ' ⭐ JUNE 3!' : ''
      const drift = String(r.utc_date) !== String(r.cairo_date) ? ' 🔀 UTC≠Cairo' : ''
      console.log(`  #${r.id} | raw: ${r.created_at} | UTC: ${r.utc_date} | Cairo: ${r.cairo_date} | total: ${r.total_amount} | barn: ${r.barn_name || '—'}${flag}${drift}`)
    }

    // Check items for specific invoices of interest
    const targetInvoices = [254, 265, 250, 251]
    console.log(`\n  📦 Checking items for target invoices: ${targetInvoices.join(', ')}`)
    for (const invId of targetInvoices) {
      const invInfo = await pool.query(
        `SELECT i.id, i.created_at, 
                (i.created_at AT TIME ZONE 'Africa/Cairo')::date AS cairo_date,
                i.total_amount, i.client_id, c.name AS client_name, i.invoice_lifecycle
         FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id
         WHERE i.id = $1`,
        [invId]
      )
      if (invInfo.rows.length > 0) {
        const r = invInfo.rows[0]
        console.log(`\n    Invoice #${r.id} | Client: ${r.client_name} (${r.client_id}) | Cairo Date: ${r.cairo_date} | Total: ${r.total_amount} | Lifecycle: ${r.invoice_lifecycle}`)
        const items = await pool.query(
          `SELECT product_name, quantity, unit_price, total_price FROM invoice_items WHERE invoice_id = $1`,
          [r.id]
        )
        for (const it of items.rows) {
          console.log(`      - ${it.product_name} × ${it.quantity} @ ${it.unit_price} = ${it.total_price}`)
        }
      } else {
        console.log(`\n    Invoice #${invId} not found in database!`)
      }
    }
  }

  // NEW: Search across the entire database for the items in the screenshot
  console.log(`\n🔍 Searching all invoice items in DB for product keywords...`)
  const keywordSearch = await pool.query(
    `SELECT ii.invoice_id, ii.product_name, ii.quantity, ii.unit_price, ii.total_price,
            i.client_id, c.name AS client_name, i.created_at,
            (i.created_at AT TIME ZONE 'Africa/Cairo')::date AS cairo_date,
            i.invoice_lifecycle, i.status
     FROM invoice_items ii
     JOIN invoices i ON i.id = ii.invoice_id
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE ii.product_name LIKE '%جروماكس%' 
        OR ii.product_name LIKE '%كالتراي%'
        OR ii.product_name LIKE '%ميدكس%'
        OR ii.product_name LIKE '%كوريزا%'
     ORDER BY i.created_at DESC`
  )
  console.log(`Found ${keywordSearch.rows.length} matching item rows:`)
  for (const r of keywordSearch.rows) {
    console.log(`  Inv #${r.invoice_id} | Client: ${r.client_name} (${r.client_id}) | Cairo Date: ${r.cairo_date} | Product: ${r.product_name} | Qty: ${r.quantity} | Total: ${r.total_price} | lifecycle: ${r.invoice_lifecycle} | status: ${r.status}`)
  }

  console.log('\n' + '='.repeat(80))
  console.log('DONE')
  await pool.end()
}

main().catch(err => {
  console.error('❌ Error:', err.message)
  process.exit(1)
})
