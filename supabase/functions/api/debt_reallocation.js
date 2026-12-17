// Shared by the Node and Edge APIs. All writes/decimal checks live in PostgreSQL.
export async function createDebtReallocation(q, sourceId, body, actor) {
  try {
    const result = await q('select create_barn_debt_reallocation($1,$2::jsonb,$3) as result', [sourceId, JSON.stringify(body), String(actor || '')])
    return result.rows[0].result
  } catch (error) {
    if (error.code === '40001' || error.code === '40P01') {
      throw Object.assign(new Error('تغير رصيد العنبر أو توجد عملية متزامنة؛ أعد تحميل الرصيد وراجع التوزيع'), { status: 409 })
    }
    if (['22023', '22P02', '22003', '23502', '23505', '23514'].includes(error.code)) {
      throw Object.assign(new Error(error.code === '22023' ? error.message : 'بيانات الإحلال غير صالحة'), { status: 400 })
    }
    throw error
  }
}

export async function reallocationTotals(q, barnId) {
  const result = await q(`select coalesce(sum(greatest(delta,0)),0) as reallocated_in,
    coalesce(sum(greatest(-delta,0)),0) as reallocated_out from barn_debt_movements where barn_id=$1`, [barnId])
  return { reallocated_in: Number(result.rows[0].reallocated_in), reallocated_out: Number(result.rows[0].reallocated_out) }
}

export async function reallocationHistory(q, barnId) {
  const result = await q(`select r.id,r.source_barn_id,r.source_name,r.total_amount,r.created_at,r.created_by,r.notes,
      jsonb_agg(jsonb_build_object('barn_id',l.target_barn_id,'name',l.target_name,'amount',l.amount,
        'balance_before',l.balance_before,'balance_after',l.balance_before+l.amount) order by l.id) as targets
    from barn_debt_reallocations r join barn_debt_reallocation_lines l on l.reallocation_id=r.id
    where r.source_barn_id=$1 or exists(select 1 from barn_debt_reallocation_lines x where x.reallocation_id=r.id and x.target_barn_id=$1)
    group by r.id order by r.created_at desc,r.id desc`, [barnId])
  return result.rows
}

// Extend an existing statement without relabeling a transfer as a payment or sale.
// Client statements receive paired zero-net movements; barn statements receive one leg.
export async function addReallocationsToStatement(q, statement, { barnId, clientId, from, to, cycleId }) {
  const values = [barnId ?? null, clientId ?? null, to || null, cycleId ?? null]
  const result = await q(`select * from barn_debt_movements
    where ($1::bigint is null or barn_id=$1) and ($2::bigint is null or client_id=$2)
      and ($4::bigint is null or cycle_id=$4)
      and ($3::date is null or (created_at at time zone 'Africa/Cairo')::date <= $3::date)
    order by created_at,reallocation_id,line_id,delta`, values)
  let opening = Number(statement.opening_balance)
  const rows = [...statement.rows]
  for (const m of result.rows) {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(m.created_at))
    const delta = Number(m.delta)
    if (cycleId == null && from && date < from) { opening += delta; continue }
    rows.push({
      id: 0, date, sort_at: new Date(m.created_at).toISOString(),
      type: delta > 0 ? 'debt_reallocation_in' : 'debt_reallocation_out',
      description: `إحلال #${m.reallocation_id} — ${delta > 0 ? 'وارد من' : 'صادر إلى'} ${m.other_barn_name}${m.notes ? ` — ${m.notes}` : ''}`,
      amount: Math.abs(delta), direction: delta > 0 ? 'debit' : 'credit',
      quantity: null, unit_price: null, barn_name: m.barn_name,
      reallocation_id: Number(m.reallocation_id), line_id: Number(m.line_id),
    })
  }
  // Stable sort preserves the invoice/payment ordering already established by the API.
  rows.sort((a,b) => new Date(a.sort_at || a.date).getTime() - new Date(b.sort_at || b.date).getTime())
  let running = opening
  rows.forEach((row,i) => {
    running = Math.round((running + (row.direction === 'debit' ? 1 : -1) * Number(row.amount)) * 10000) / 10000
    rows[i] = { ...row, id:i+1, running_balance:running }
  })
  return { ...statement, opening_balance: Math.round(opening * 10000) / 10000, closing_balance: running, rows }
}
