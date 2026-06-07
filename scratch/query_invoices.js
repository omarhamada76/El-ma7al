import pg from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DB_URL,
});

async function main() {
  try {
    // 1. Find client named "شنوده"
    const clientsRes = await pool.query(`
      SELECT id, name, balance, initial_debt 
      FROM clients 
      WHERE name LIKE '%شنوده%' OR name LIKE '%شنودة%'
    `);
    console.log('--- Clients found matching "شنوده" ---');
    console.log(clientsRes.rows);

    if (clientsRes.rows.length === 0) {
      console.log('No clients found matching "شنوده". Listing some clients instead:');
      const someClients = await pool.query('SELECT id, name FROM clients LIMIT 10');
      console.log(someClients.rows);
      return;
    }

    const clientId = clientsRes.rows[0].id;

    // 2. Fetch all invoices for this client
    const invoicesRes = await pool.query(`
      SELECT id, total_amount, paid_amount, remaining_amount, created_at, invoice_lifecycle, billing_cycle_id
      FROM invoices
      WHERE client_id = $1
      ORDER BY created_at DESC
    `, [clientId]);

    console.log(`\n--- All Invoices for client "${clientsRes.rows[0].name}" (ID: ${clientId}) ---`);
    for (const inv of invoicesRes.rows) {
      console.log({
        id: inv.id,
        total_amount: inv.total_amount,
        paid_amount: inv.paid_amount,
        remaining_amount: inv.remaining_amount,
        created_at: inv.created_at,
        created_at_local: new Date(inv.created_at).toLocaleString('en-US', { timeZone: 'Africa/Cairo' }),
        created_at_utc: new Date(inv.created_at).toUTCString(),
        invoice_lifecycle: inv.invoice_lifecycle,
        billing_cycle_id: inv.billing_cycle_id,
      });
    }

    // 3. Fetch all payments for this client
    const paymentsRes = await pool.query(`
      SELECT id, amount, payment_date, created_at, payment_method, invoice_id, billing_cycle_id
      FROM payments
      WHERE client_id = $1
      ORDER BY created_at DESC
    `, [clientId]);

    console.log(`\n--- All Payments for client "${clientsRes.rows[0].name}" ---`);
    console.log(paymentsRes.rows);

  } catch (err) {
    console.error(err);
  } finally {
    await pool.end();
  }
}

main();
