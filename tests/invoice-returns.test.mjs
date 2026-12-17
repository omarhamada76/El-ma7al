import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { PGlite } from '@electric-sql/pglite'
import ts from 'typescript'
import { addReallocationsToStatement } from '../supabase/functions/api/debt_reallocation.js'
import { addReturnsToStatement, getStatementReturns } from '../supabase/functions/api/statement_returns.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

test('partial and full returns restore stock and appear once on the client statement', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table clients(id bigint primary key, initial_debt numeric);
      create table barns(id bigint primary key, client_id bigint, initial_debt numeric, name text);
      create table products(id bigint primary key, unit_type text);
      create table invoices(id bigint primary key, client_id bigint, barn_id bigint, warehouse_id bigint,
        total_amount numeric, profit_amount numeric, paid_amount numeric, remaining_amount numeric,
        discount_amount numeric, status text, invoice_lifecycle text, created_at timestamptz, updated_at timestamptz);
      create table invoice_items(id bigint primary key, invoice_id bigint references invoices,
        product_id bigint, batch_id bigint, sold_from_bag_id bigint, batch_warehouse_id bigint,
        product_name text, quantity numeric, unit_price numeric, unit_purchase_price numeric, total_price numeric);
      create table product_batches(id bigint primary key, product_id bigint, warehouse_id bigint,
        quantity numeric, updated_at timestamptz);
      create table invoice_item_batches(id bigint primary key, invoice_item_id bigint, batch_id bigint, quantity numeric);
      create table product_warehouse_stock(product_id bigint, warehouse_id bigint, quantity numeric,
        updated_at timestamptz, primary key(product_id, warehouse_id));
      create table return_documents(id bigserial primary key, invoice_id bigint references invoices, client_id bigint,
        barn_id bigint, notes text, created_at timestamptz);
      create table return_items(id bigserial primary key, return_document_id bigint references return_documents,
        invoice_item_id bigint references invoice_items, batch_id bigint, bag_instance_id bigint,
        returned_quantity numeric, notes text, return_date timestamptz);
      create table payments(id bigint, client_id bigint, barn_id bigint, payment_date date, created_at timestamptz,
        amount numeric, payment_method text, invoice_id bigint, notes text, settled_at timestamptz);
      create table barn_debt_movements(barn_id bigint, client_id bigint, cycle_id bigint, created_at timestamptz,
        reallocation_id bigint, line_id bigint, delta numeric);
      insert into clients values (1, 50), (2, 0);
      insert into barns values (1, 1, 0, 'عنبر اختبار');
      insert into products values (1, 'piece');
      insert into invoices values (1, 1, 1, 1, 200, 100, 0, 200, 0, 'معلق', 'active', now() - interval '1 day', null);
      insert into invoice_items values (1, 1, 1, 1, null, null, 'منتج اختبار', 2, 100, 50, 200);
      insert into product_batches values (1, 1, 1, 5, now());
      insert into invoice_item_batches values (1, 1, 1, 2);
      insert into product_warehouse_stock values (1, 1, 5, now());
    `)
    await db.exec(read('../supabase/migrations/20260430180000_sync_returns_logic.sql'))

    let handler
    const context = vm.createContext({
      console, Intl, Date, Request, Response, URL, TextEncoder, crypto: webcrypto,
      verify: async () => ({ sub: 'test-user', role: 'admin' }),
      pg: { Pool: class {
        async connect() { return { query: db.query.bind(db), release() {} } }
      } },
      addReallocationsToStatement, addReturnsToStatement, getStatementReturns,
      Deno: {
        env: { get: key => key === 'DB_URL' ? 'postgresql://test-only' : 'test-secret' },
        serve: fn => { handler = fn },
      },
    })
    const source = read('../supabase/functions/api/index.ts')
      .replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    vm.runInContext(ts.transpile(source, { target: ts.ScriptTarget.ES2022 }), context)

    const call = (path, body) => handler(new Request(`http://test/api/v1${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-access-token': 'test', 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    }))
    const returnItem = () => call('/invoices/1/items/1/return', { returned_quantity: 1 })
    const statement = async (clientId = 1, filter = '') => {
      const response = await call(`/clients/${clientId}/account-statement${filter}`)
      assert.equal(response.status, 200)
      return response.json()
    }

    for (const [returns, invoiceTotal, stock] of [[1, 100, 6], [2, 0, 7]]) {
      const response = await returnItem()
      const invoice = await response.json()
      assert.equal(response.status, 200, JSON.stringify(invoice))
      assert.equal(Number(invoice.total_amount), invoiceTotal)

      const { rows, closing_balance } = await statement()
      assert.deepEqual(rows.map(row => row.type), ['invoice', ...Array(returns).fill('return')])
      assert.equal(closing_balance, 50 + invoiceTotal)
      assert.equal(rows[0].amount, 200)
      assert.equal(rows[0].items[0].quantity, 2)
      assert.equal(rows[0].items[0].total_price, 200)
      assert.equal(rows[0].running_balance, 250)
      for (const [index, row] of rows.slice(1).entries()) {
        assert.equal(row.invoice_id, 1)
        assert.equal(row.quantity, 1)
        assert.equal(row.unit_price, 100)
        assert.equal(row.direction, 'credit')
        assert.equal(row.amount, 100)
        assert.equal(row.running_balance, 150 - index * 100)
      }
      const stockRows = await db.query('select quantity from product_warehouse_stock')
      assert.equal(Number(stockRows.rows[0].quantity), stock)
    }

    assert.equal((await returnItem()).ok, false)
    assert.equal((await statement()).rows.filter(row => row.type === 'return').length, 2)
    assert.deepEqual((await statement(2)).rows, [])

    const saleDate = (await db.query("select (created_at at time zone 'Africa/Cairo')::date::text as day from invoices")).rows[0].day
    const returnDate = (await db.query("select (return_date at time zone 'Africa/Cairo')::date::text as day from return_items limit 1")).rows[0].day
    const saleOnly = await statement(1, `?to=${saleDate}`)
    assert.deepEqual(saleOnly.rows.map(row => row.amount), [200])
    assert.equal(saleOnly.closing_balance, 250)
    const returnsOnly = await statement(1, `?from=${returnDate}`)
    assert.equal(returnsOnly.opening_balance, 250)
    assert.deepEqual(returnsOnly.rows.map(row => row.type), ['return', 'return'])
    assert.equal(returnsOnly.closing_balance, 50)

    // A fixed invoice discount limits the amount credited on the last return.
    await db.exec('update invoices set discount_amount = 25')
    const discounted = await statement()
    assert.deepEqual(discounted.rows.map(row => row.amount), [175, 100, 75])
    assert.equal(discounted.closing_balance, 50)
  } finally {
    await db.close()
  }
})
