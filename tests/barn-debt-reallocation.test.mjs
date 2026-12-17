import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID, webcrypto } from 'node:crypto'
import vm from 'node:vm'
import ts from 'typescript'
import { PGlite } from '@electric-sql/pglite'
import { createDebtReallocation, reallocationHistory, reallocationTotals, addReallocationsToStatement } from '../supabase/functions/api/debt_reallocation.js'

// Actual PostgreSQL in memory. Never reads .env or connects to production.
let db
let edgeHandler, nodeDb
const q = (sql, args) => db.query(sql, args)
const scalar = async sql => Object.values((await q(sql)).rows[0])[0]
const payload = (targets, expected = '3000') => ({ request_id: randomUUID(), expected_balance: expected, targets, notes: 'اختبار الإحلال' })
const debt = async id => Number(await scalar(`select barn_current_debt(${id})`))
before(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE clients(id bigint PRIMARY KEY, name text, initial_debt numeric DEFAULT 0);
    CREATE TABLE barns(id bigserial PRIMARY KEY,client_id bigint REFERENCES clients(id),name text,initial_debt numeric(12,4) DEFAULT 0,total_invoices int DEFAULT 0,total_profit numeric DEFAULT 0);
    CREATE TABLE barn_billing_cycles(id bigserial PRIMARY KEY,barn_id bigint REFERENCES barns(id),started_at date DEFAULT current_date,ended_at date,carry_in numeric(12,4) DEFAULT 0,carryover_out numeric(12,4),closed_at timestamptz);
    CREATE TABLE invoices(id bigserial PRIMARY KEY,client_id bigint,barn_id bigint,total_amount numeric,profit_amount numeric,invoice_lifecycle text,created_at timestamptz DEFAULT now(),barn_billing_cycle_id bigint);
    CREATE TABLE payments(id bigserial PRIMARY KEY,client_id bigint,barn_id bigint,amount numeric,payment_method text,created_at timestamptz DEFAULT now(),barn_billing_cycle_id bigint);
    CREATE TABLE safe_transactions(id bigserial PRIMARY KEY,amount numeric);
    CREATE TABLE product_warehouse_stock(product_id bigint,quantity numeric);
    ALTER TABLE invoices ADD COLUMN paid_amount numeric DEFAULT 0, ADD COLUMN remaining_amount numeric DEFAULT 0, ADD COLUMN status text DEFAULT 'pending';
    ALTER TABLE payments ADD COLUMN payment_date date DEFAULT current_date, ADD COLUMN invoice_id bigint, ADD COLUMN notes text, ADD COLUMN settled_at timestamptz;
    CREATE TABLE invoice_items(id bigserial,invoice_id bigint,product_name text,quantity numeric,total_price numeric);
    INSERT INTO clients VALUES (1,'العميل',100),(2,'عميل آخر',0);
    INSERT INTO barns(client_id,name,initial_debt) VALUES (1,'الأب',500),(1,'موجود',250),(2,'عميل آخر',50);
    INSERT INTO barn_billing_cycles(barn_id,carry_in) VALUES (1,500),(2,250);
    INSERT INTO invoices(client_id,barn_id,total_amount,profit_amount,invoice_lifecycle,barn_billing_cycle_id) VALUES (1,1,3000,600,'active',1),(1,1,900,180,'cancelled',1);
    INSERT INTO payments(client_id,barn_id,amount,payment_method,barn_billing_cycle_id) VALUES (1,1,500,'cash',1),(1,1,2500,'deferred',1);
    INSERT INTO safe_transactions(amount) VALUES (500);
    INSERT INTO product_warehouse_stock VALUES (10,20);
  `)
  await db.exec(readFileSync(new URL('../supabase/migrations/20260921180000_barn_debt_reallocations.sql', import.meta.url), 'utf8'))
  await db.exec(readFileSync(new URL('../supabase/migrations/20260921230000_allow_cross_client_reallocation.sql', import.meta.url), 'utf8'))
  await db.exec(readFileSync(new URL('../supabase/migrations/20260922170000_allow_partial_reallocation.sql', import.meta.url), 'utf8'))
  // Run the real handlers/data layer with a PostgreSQL adapter; imports/network are stubbed.
  const pg = { Pool: class { query(sql,args) { return q(sql,args) } async connect() { return { query:q, release() {} } } } }
  const common = { console, Intl, Date, Request, Response, URL, TextEncoder, crypto:webcrypto, pg,
    createDebtReallocation, reallocationHistory, reallocationTotals, addReallocationsToStatement }
  const stripImports = source => source.replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '').replace(/^import\s+['"][^'"]+['"];?\s*$/gm, '')
  const edgeContext = vm.createContext({ ...common, verify: async token => ({ sub:'test-user', role:token }),
    Deno: { env: { get: key => key === 'DB_URL' ? 'postgresql://test-only' : 'test-secret' }, serve: fn => { edgeHandler=fn } } })
  const edgeSource = stripImports(readFileSync(new URL('../supabase/functions/api/index.ts', import.meta.url),'utf8'))
  vm.runInContext(ts.transpile(edgeSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None }), edgeContext)
  const nodeContext = vm.createContext({ ...common, process: { env: { DB_URL:'postgresql://test-only' } } })
  const nodeSource = stripImports(readFileSync(new URL('../server/pgdb.js', import.meta.url),'utf8')).replace(/^export /gm,'')
  vm.runInContext(nodeSource+'\nglobalThis.testDb = {getBarnById,getBarnBalance,getBarnsByClientId,getAccountStatementBarn,getAccountStatementClient,getAccountStatementForBarnCycle};',nodeContext)
  nodeDb = nodeContext.testDb
})
after(async () => { await db?.close() })

test('rejects invalid distributions without changing any records', async () => {
  const cases = [
    [], [{ barn_id: 2, amount: '3001' }],
    [{ barn_id: 1, amount: '3000' }],
    [{ barn_id: 999, amount: '3000' }], [{ barn_id: 2, amount: '-3000' }],
    [{ barn_id: 2, amount: '0' }], [{ barn_id: 2, amount: '3000.00001' }],
    [{ barn_id: 2, amount: 'NaN' }], [{ barn_id: 2, amount: 'Infinity' }],
    [{ barn_id: 2, amount: '1000' }, { barn_id: 2, amount: '2000' }],
    [{ new_barn: { name: ' ' }, amount: '3000' }],
    [{ new_barn: { name: 'موجود' }, amount: '3000' }],
    [{ new_barn: { name: 'جديد' }, amount: '1000' }, { new_barn: { name: 'جديد' }, amount: '2000' }],
    [{ barn_id: 2, new_barn: { name: 'غلط' }, amount: '3000' }],
  ]
  for (const targets of cases) await assert.rejects(() => createDebtReallocation(q, 1, payload(targets), 'admin'), e => e.status === 400)
  await assert.rejects(() => createDebtReallocation(q, 1, payload([{ barn_id: 2, amount: '3000' }], '3100'), 'admin'), e => e.status === 409)
  assert.equal(await scalar('select count(*)::int from barns'), 3)
  assert.equal(await scalar('select count(*)::int from barn_debt_reallocations'), 0)
  assert.equal(await debt(1), 3000)
})

let savedRequest, operation
test('distributes 3000 across existing/new barns, preserving all other accounting', async () => {
  const tables = ['invoices','payments','safe_transactions','product_warehouse_stock','clients']
  const snapshot = async () => Promise.all(tables.map(t => scalar(`select coalesce(jsonb_agg(t),'[]') from ${t} t`)))
  const before = await snapshot()
  savedRequest = payload([{ barn_id: 2, amount: '1000' }, { new_barn: { name: 'جديد 1' }, amount: '1200' }, { new_barn: { name: 'جديد 2' }, amount: '800' }])
  operation = await createDebtReallocation(q, 1, savedRequest, 'admin')
  assert.equal(await debt(1), 0)
  assert.equal(await debt(2), 1250)
  assert.equal(await scalar("select barn_current_debt(id) from barns where name='جديد 1'"), '1200.0000')
  assert.equal(Number(await scalar('select sum(delta) from barn_debt_movements')), 0)
  assert.deepEqual(await snapshot(), before)
  assert.equal(Number(await scalar('select sum(initial_debt) from barns where client_id=1')), 750)
  assert.deepEqual(await reallocationTotals(q, 1), { reallocated_in: 0, reallocated_out: 3000 })
  const history = await reallocationHistory(q, 2)
  assert.equal(history.length, 1)
  assert.equal(history[0].targets.length, 3)
  assert.equal(Number(history[0].targets[0].balance_after), 1250)
})

test('same request is idempotent; changed payload and repeated full transfer are rejected', async () => {
  const replay = await createDebtReallocation(q, 1, savedRequest, 'admin')
  assert.equal(replay.id, operation.id)
  assert.equal(replay.replayed, true)
  await assert.rejects(() => createDebtReallocation(q, 1, { ...savedRequest, notes: 'changed' }, 'admin'))
  await assert.rejects(() => createDebtReallocation(q, 1, savedRequest, 'different-admin'))
  await assert.rejects(() => createDebtReallocation(q, 1, { ...savedRequest, request_id: randomUUID() }, 'admin'))
  assert.equal(await scalar('select count(*)::int from barns'), 5)
})

test('both real backends expose consistent barn balances and statements', async () => {
  const fetchEdge = async path => {
    const response = await edgeHandler(new Request(`http://test/api/v1${path}`, { headers:{ authorization:'Bearer admin' } }))
    const body = await response.json()
    assert.equal(response.status,200,JSON.stringify(body))
    return body
  }
  for(const id of [1,2]) {
    const expected = await debt(id)
    for (const result of [await nodeDb.getBarnById(id), await nodeDb.getBarnBalance(id), await fetchEdge(`/barns/${id}`), await fetchEdge(`/barns/${id}/balance`)]) assert.equal(result.balance,expected)
    for (const statement of [await nodeDb.getAccountStatementBarn(id), await fetchEdge(`/barns/${id}/statement`), await nodeDb.getAccountStatementForBarnCycle(id), await fetchEdge(`/barn-billing-cycles/${id}/account-statement`)]) assert.equal(statement.closing_balance,expected)
  }
  for (const list of [await nodeDb.getBarnsByClientId(1), await fetchEdge('/clients/1/barns')]) {
    assert.equal(list.find(b => Number(b.id) === 1).balance,0)
    assert.equal(list.find(b => Number(b.id) === 2).balance,1250)
  }
  assert.equal((await nodeDb.getAccountStatementClient(1)).closing_balance,3350)
  assert.equal((await fetchEdge('/clients/1/statement')).closing_balance,3350)
})

test('real Edge endpoint rejects staff/anonymous and accepts admin read access', async () => {
  for (const role of [null,'staff']) {
    const response = await edgeHandler(new Request('http://test/api/v1/barns/1/debt-reallocations', {
      method:'POST', headers: role ? {authorization:`Bearer ${role}`, 'content-type':'application/json'} : {}, body:JSON.stringify(savedRequest),
    }))
    assert.equal(response.status, role ? 403 : 401)
  }
  const response = await edgeHandler(new Request('http://test/api/v1/barns/1/debt-reallocations', {headers:{authorization:'Bearer admin'}}))
  assert.equal(response.status,200)
  assert.equal((await response.json()).length,1)
})

test('audit records are immutable and linked barns cannot be deleted', async () => {
  await assert.rejects(() => q('update barn_debt_reallocations set notes=$1', ['changed']))
  await assert.rejects(() => q('delete from barn_debt_reallocation_lines'))
  await assert.rejects(() => q('delete from barns where id=2'))
  assert.equal(await scalar('select count(*)::int from barn_debt_reallocation_lines'), 3)
})

test('statements, opening balances, historical cutoffs and cycle carryover reconcile', async () => {
  const empty = { opening_balance: 3000, closing_balance: 3000, rows: [] }
  const full = await addReallocationsToStatement(q, empty, { barnId: 1 })
  assert.equal(full.closing_balance, 0)
  assert.equal(full.rows.length, 3)
  assert(full.rows.every(r => r.type === 'debt_reallocation_out'))
  const recipient = await addReallocationsToStatement(q, { ...empty, opening_balance: 250 }, { barnId: 2 })
  assert.equal(recipient.closing_balance, 1250)
  const client = await addReallocationsToStatement(q, { ...empty, opening_balance: 3350 }, { clientId: 1 })
  assert.equal(client.closing_balance, 3350)
  assert.equal(client.rows.length, 6)
  const future = await addReallocationsToStatement(q, empty, { barnId: 1, from: '2100-01-01' })
  assert.equal(future.opening_balance, 0)
  assert.equal(future.rows.length, 0)
  const past = await addReallocationsToStatement(q, empty, { barnId: 1, to: '2000-01-01' })
  assert.equal(past.closing_balance, 3000)
  assert.equal(await scalar("select barn_reallocation_net(1,'2000-01-01')"), '0')
  const cycle = await addReallocationsToStatement(q, empty, { barnId: 1, cycleId: 1 })
  assert.equal(cycle.closing_balance, 0)
  const laterCycle = await addReallocationsToStatement(q, { ...empty, opening_balance: 0 }, { barnId: 1, cycleId: 999 })
  assert.equal(laterCycle.closing_balance, 0)
  assert.equal(laterCycle.rows.length, 0)
})

test('cycle close/start includes transfers and excludes deferred placeholder payments', async () => {
  const result = await q("select change_barn_billing_cycle(1,'close-and-start','{}') as result")
  const cycles = result.rows[0].result
  assert.equal(Number(cycles.closed_cycle.carryover_out), 0)
  assert.equal(Number(cycles.new_cycle.carry_in), 0)
  await assert.rejects(() => q("select change_barn_billing_cycle(1,'start','{}')"))
  const target = await q("select change_barn_billing_cycle(2,'end','{}') as result")
  assert.equal(Number(target.rows[0].result.carryover_out), 1250)
})

test('new payments reduce transferred debt and fractional reallocation remains exact', async () => {
  await q("insert into payments(client_id,barn_id,amount,payment_method) values (1,2,250,'cash')")
  assert.equal(await debt(2), 1000)
  await createDebtReallocation(q, 2, payload([{ barn_id: 1, amount: '0.0001' }, { new_barn: { name: 'كسور' }, amount: '999.9999' }], '1000'), 'admin')
  assert.equal(await debt(2), 0)
  assert.equal(await debt(1), 0.0001)
  assert.equal(Number(await scalar('select sum(delta) from barn_debt_movements')), 0)
})

test('a late failure rolls back new barns and the operation header together', async () => {
  await db.exec(`CREATE FUNCTION fail_test_line() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$;
    CREATE TRIGGER test_fail BEFORE INSERT ON barn_debt_reallocation_lines FOR EACH ROW EXECUTE FUNCTION fail_test_line();`)
  const before = await scalar('select count(*)::int from barns')
  await assert.rejects(() => createDebtReallocation(q, 1, payload([{ new_barn: { name: 'rollback' }, amount: '0.0001' }], '0.0001'), 'admin'))
  assert.equal(await scalar('select count(*)::int from barns'), before)
  assert.equal(await debt(1), 0.0001)
  await db.exec('DROP TRIGGER test_fail ON barn_debt_reallocation_lines')
})

test('anonymous and authenticated database roles cannot call the write function', async () => {
  for (const role of ['anon','authenticated']) {
    await db.exec(`SET ROLE ${role}`)
    await assert.rejects(() => createDebtReallocation(q, 1, savedRequest, 'admin'), /permission denied/)
    await db.exec('RESET ROLE')
  }
})

test('allows debt reallocation to a barn belonging to another client', async () => {
  await q("insert into invoices(client_id,barn_id,total_amount,profit_amount,invoice_lifecycle) values (1,1,1000,100,'active')")
  const currentDebt = await debt(1)
  const barn3Before = await debt(3)
  const crossClientOp = await createDebtReallocation(q, 1, payload([{ barn_id: 3, amount: String(currentDebt) }], String(currentDebt)), 'admin')
  assert.equal(crossClientOp.replayed, false)
  assert.equal(await debt(1), 0)
  assert.equal(await debt(3), barn3Before + currentDebt)
})

test('allows partial reallocation — remainder stays on source barn', async () => {
  // Give barn 3 some more debt to work with
  await q("insert into invoices(client_id,barn_id,total_amount,profit_amount,invoice_lifecycle) values (2,3,5000,500,'active')")
  const barn3Debt = await debt(3)
  const barn2Before = await debt(2)
  // Transfer only 1000 out of barn3's balance
  const partialOp = await createDebtReallocation(q, 3, payload([{ barn_id: 2, amount: '1000' }], String(barn3Debt)), 'admin')
  assert.equal(partialOp.replayed, false)
  // Source barn should still have remaining debt
  assert.equal(await debt(3), barn3Debt - 1000)
  assert.ok(await debt(3) > 0, 'source barn should retain remaining balance')
  // Target barn should receive exactly 1000
  assert.equal(await debt(2), barn2Before + 1000)
  // Movements should still sum to zero
  assert.equal(Number(await scalar('select sum(delta) from barn_debt_movements')), 0)
})
