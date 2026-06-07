import Database from 'better-sqlite3'
const db = new Database('server/data.db', { readonly: true })

console.log('--- Client "شنوده" Info ---')
const client = db.prepare("SELECT * FROM clients WHERE name LIKE '%شنوده%'").all()
console.log('Clients:', client)

if (client.length > 0) {
  const cid = client[0].id
  console.log(`\n--- ALL Invoices in SQLite for client ID ${cid} ---`)
  const invoices = db.prepare("SELECT * FROM invoices WHERE client_id = ?").all(cid)
  for (const inv of invoices) {
    console.log(`Invoice #${inv.id} | Date: ${inv.created_at} | Total: ${inv.total_amount} | status: ${inv.status} | lifecycle: ${inv.invoice_lifecycle}`)
  }
}

console.log('\n--- ALL Invoices in SQLite on or near June 3rd, 2026 ---')
const invoicesNearJune3 = db.prepare(
  "SELECT * FROM invoices WHERE created_at LIKE '%2026-06-03%' OR created_at LIKE '%2026-06-02%'"
).all()
for (const inv of invoicesNearJune3) {
  console.log(`Invoice #${inv.id} | Client: ${inv.client_id} | Date: ${inv.created_at} | Total: ${inv.total_amount}`)
}

console.log('\n--- Search SQLite for items in screenshot ---')
const matchingItems = db.prepare(`
  SELECT ii.*, i.client_id, i.created_at, i.status, i.invoice_lifecycle
  FROM invoice_items ii
  JOIN invoices i ON i.id = ii.invoice_id
  WHERE ii.product_name LIKE '%جروماكس%' 
     OR ii.product_name LIKE '%كالتراي%'
     OR ii.product_name LIKE '%ميدكس%'
     OR ii.product_name LIKE '%كوريزا%'
`).all()
console.log(`Found ${matchingItems.length} matching rows:`)
for (const r of matchingItems) {
  console.log(`Inv #${r.invoice_id} | Client: ${r.client_id} | Date: ${r.created_at} | Product: ${r.product_name} | Qty: ${r.quantity} | Total: ${r.total_price} | lifecycle: ${r.invoice_lifecycle}`)
}

db.close()
