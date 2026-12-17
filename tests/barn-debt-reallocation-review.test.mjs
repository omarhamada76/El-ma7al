// Cross-feature review probes. All data is isolated in PGlite; no .env or network.
// A failing assertion records a release issue, not an expected-success fixture.
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID, webcrypto } from 'node:crypto'
import vm from 'node:vm'
import ts from 'typescript'
import { PGlite } from '@electric-sql/pglite'
import * as transfers from '../supabase/functions/api/debt_reallocation.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const fixture = read('./barn-debt-reallocation.test.mjs').match(/await db\.exec\(`([\s\S]*?)`\)/)[1]
const stripImports = source => source.replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '').replace(/^import\s+['"][^'"]+['"];?\s*$/gm, '')
let db, edgeHandler, nodeDb, afterQuery
const q = async (sql,args) => {
  const result = await db.query(sql,args)
  if (afterQuery) await afterQuery(sql,args,result)
  return result
}
const request = () => ({request_id:randomUUID(),expected_balance:'3000',notes:'confidential review note',targets:[{barn_id:2,amount:'3000'}]})
const move = () => transfers.createDebtReallocation(q,1,request(),'test-user')
async function api(path, role='admin', method='GET', body) {
  const response=await edgeHandler(new Request(`http://test/api/v1${path}`,{method,headers:{authorization:`Bearer ${role}`,'content-type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})}))
  return {status:response.status,body:await response.json()}
}
before(async () => {
  db=new PGlite()
  const pg={Pool:class {query(sql,args){return q(sql,args)} async connect(){return {query:q,release(){}}}}}
  const common={console,Intl,Date,Request,Response,URL,TextEncoder,crypto:webcrypto,pg,...transfers}
  const edge=vm.createContext({...common,verify:async token=>({sub:'test-user',role:token}),Deno:{env:{get:key=>key==='DB_URL'?'postgresql://test-only':'test-secret'},serve:fn=>{edgeHandler=fn}}})
  vm.runInContext(ts.transpile(stripImports(read('../supabase/functions/api/index.ts')),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),edge)
  const node=vm.createContext({...common,process:{env:{DB_URL:'postgresql://test-only'}}})
  vm.runInContext(stripImports(read('../server/pgdb.js')).replace(/^export /gm,'')+'\nglobalThis.testDb={getInvoiceById,getPaymentById,getClientBalance,getBarnBalance,getAccountStatementBarn,getAccountStatementClient};',node)
  nodeDb=node.testDb
})
beforeEach(async () => {
  afterQuery=null
  await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  // Roles survive schema reset.
  const setup=fixture.replace('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;', '')
  if (!(await db.query("select 1 from pg_roles where rolname='anon'")).rows.length) await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;')
  await db.exec(setup)
  await db.exec(read('../supabase/migrations/20260921180000_barn_debt_reallocations.sql'))
  await db.exec(`ALTER TABLE invoices ADD COLUMN updated_at timestamptz DEFAULT now(), ADD COLUMN warehouse_id bigint;
    CREATE TABLE warehouses(id bigint, name_ar text);
    CREATE TABLE products(id bigint,unit_type text);
    ALTER TABLE invoice_items ADD COLUMN product_id bigint;`)
})
after(async()=>{await db?.close()})

test('historical receipts stay unchanged; later invoice/payment receipts include redistribution', async () => {
  const oldInvoice=await nodeDb.getInvoiceById(1)
  const oldPayment=await nodeDb.getPaymentById(1)
  const beforeClient=await nodeDb.getClientBalance(1)
  await move()
  assert.deepEqual(await nodeDb.getInvoiceById(1),oldInvoice)
  assert.deepEqual(await nodeDb.getPaymentById(1),oldPayment)
  assert.equal((await nodeDb.getClientBalance(1)).balance,beforeClient.balance)
  const inv=(await q("insert into invoices(client_id,barn_id,total_amount,profit_amount,created_at) values(1,2,100,10,clock_timestamp()) returning id")).rows[0].id
  const pay=(await q("insert into payments(client_id,barn_id,amount,payment_method,created_at) values(1,2,50,'cash',clock_timestamp()) returning id")).rows[0].id
  for(const result of [await nodeDb.getInvoiceById(inv),(await api(`/invoices/${inv}`)).body]) {
    assert.equal(result.barn_balance_before,3250)
    assert.equal(result.barn_balance_after,3350)
  }
  for(const result of [await nodeDb.getPaymentById(pay),(await api(`/payments/${pay}`)).body]) {
    assert.equal(result.barn_balance_before,3350)
    assert.equal(result.barn_balance_after,3300)
  }
})

test('editing/cancelling source activity keeps combined debt and client statements reconciled', async () => {
  await move()
  await q("update invoices set total_amount=2800 where id=1")
  await q("delete from payments where id=1")
  const source=await nodeDb.getAccountStatementBarn(1)
  const target=await nodeDb.getAccountStatementBarn(2)
  const client=await nodeDb.getAccountStatementClient(1)
  assert.equal(source.closing_balance,300)
  assert.equal(target.closing_balance,3250)
  assert.equal(client.closing_balance,source.closing_balance+target.closing_balance+100)
  await q("update invoices set invoice_lifecycle='cancelled' where id=1")
  assert.equal((await nodeDb.getAccountStatementBarn(1)).closing_balance,-2500)
  assert.equal((await nodeDb.getClientBalance(1)).balance,850)
})

test('staff cannot recover administrator-only transfer details through statement aliases', async () => {
  await move()
  assert.equal((await api('/barns/1/debt-reallocations','staff')).status,403)
  for(const path of ['/barns/1/statement','/barns/1/account-statement','/account-statement/barn/1','/clients/1/statement']) {
    const response=await api(path,'staff')
    assert.equal(response.status,403,`${path} exposes transfer rows/notes to staff: ${JSON.stringify(response.body.rows?.filter(r=>r.reallocation_id))}`)
  }
})

test('same-second statements preserve transfer/invoice chronology in the Edge API', async () => {
  await q('begin')
  const op=(await q(`insert into barn_debt_reallocations(client_id,source_barn_id,source_name,total_amount,notes,created_by,created_at,request_id,request_payload)
    values(1,1,'الأب',3000,'','test-user','2026-09-21T12:00:00.100Z',$1,'{}') returning id`,[randomUUID()])).rows[0].id
  await q("insert into barn_debt_reallocation_lines(reallocation_id,target_barn_id,target_name,amount,balance_before) values($1,2,'موجود',3000,250)",[op])
  await q('commit')
  const inv=(await q("insert into invoices(client_id,barn_id,total_amount,created_at) values(1,2,100,'2026-09-21T12:00:00.200Z') returning id")).rows[0].id
  const statement=(await api('/barns/2/statement')).body
  const transferIndex=statement.rows.findIndex(r=>r.reallocation_id)
  const invoiceIndex=statement.rows.findIndex(r=>Number(r.invoice_id)===Number(inv))
  assert(transferIndex<invoiceIndex,JSON.stringify(statement.rows))
})

test('balance reads do not combine pre-transfer adjustments with post-transfer invoices', async () => {
  afterQuery=async sql=>{
    if(!sql.includes('as reallocated_out from barn_debt_movements')) return
    afterQuery=null
    await move()
    await q("insert into invoices(client_id,barn_id,total_amount) values(1,1,500)")
  }
  const response=await api('/barns/1/balance')
  // Valid committed source balances are 3000 (before), 0 (transfer), or 500 (new sale).
  assert([3000,0,500].includes(response.body.balance),`Impossible mixed-snapshot balance: ${response.body.balance}`)
})

async function completeOperationalTables() {
  const tables=['users','product_batches','inventory_adjustments','bag_instances','suppliers','inventory_transfers','inventory_transfer_items','client_billing_cycles','invoice_item_bags','invoice_item_batches','digital_wallets','wallet_transactions','supplier_purchases','supplier_purchase_items','supplier_payments','return_documents','return_items','settings','app_settings','categories']
  for(const table of tables) await q(`create table if not exists ${table}(id bigint)`)
}

test('backup export remains relationally consistent if a transfer occurs during export', async () => {
  await completeOperationalTables()
  afterQuery=async sql=>{
    if(sql!=='select * from "barn_debt_reallocations"') return
    afterQuery=null
    await move()
  }
  const response=await api('/backup/export','super_admin')
  assert.equal(response.status,200)
  const ids=new Set(response.body.barn_debt_reallocations.map(r=>r.id))
  assert(response.body.barn_debt_reallocation_lines.every(line=>ids.has(line.reallocation_id)), 'Backup contains lines whose transfer header is absent')
})

test('reset-test-data still works after an authorized transfer', async () => {
  await completeOperationalTables()
  await q('alter table product_batches add column quantity numeric,add column kg_remaining numeric,add column bag_count int')
  await q('alter table bag_instances add column kg_remaining numeric,add column status text')
  await move()
  const response=await api('/settings/reset-test-data','super_admin','POST',{})
  assert.equal(response.status,200,JSON.stringify(response.body))
})
