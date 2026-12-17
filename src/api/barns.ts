import { api } from './client'
import type { Barn, BarnBalance } from '@/types/api'

export async function getBarn(id: string): Promise<Barn> {
  return api.get(`/barns/${id}`)
}

export async function getBarnBalance(
  id: string,
  params: { from?: string; to?: string; cycle_id?: number } = {}
): Promise<BarnBalance> {
  const q = new URLSearchParams()
  if (params.from) q.set('from', params.from)
  if (params.to) q.set('to', params.to)
  if (params.cycle_id != null) q.set('cycle_id', String(params.cycle_id))
  const qs = q.toString()
  return api.get(`/barns/${id}/balance${qs ? `?${qs}` : ''}`)
}

export async function getBarns(): Promise<Barn[]> {
  return api.get('/barns')
}


export async function createBarn(
  clientId: string,
  body: { name: string; initial_debt?: number }
): Promise<Barn> {
  return api.post(`/clients/${clientId}/barns`, body)
}

export async function updateBarn(id: string, body: Partial<Pick<Barn, 'name' | 'initial_debt'>> & { archived?: boolean }): Promise<Barn> {
  return api.patch(`/barns/${id}`, body)
}

export async function deleteBarn(id: string): Promise<void> {
  return api.delete(`/barns/${id}`)
}
