import { api } from './client'

export interface ReallocationRequest {
  request_id: string
  expected_balance: string
  notes: string
  targets: Array<{ barn_id: number; amount: string } | { new_barn: { name: string }; amount: string }>
}
export interface BarnReallocation {
  id: number
  source_barn_id: number
  source_name: string
  total_amount: number
  created_at: string
  created_by: string
  notes: string
  targets: Array<{ barn_id: number; name: string; amount: number; balance_before: number; balance_after: number }>
}
export function createBarnReallocation(id: string, body: ReallocationRequest) {
  return api.post<{ id: number; total_amount: number; replayed: boolean }>(`/barns/${id}/debt-reallocations`, body)
}
export function getBarnReallocations(id: string): Promise<BarnReallocation[]> {
  return api.get(`/barns/${id}/debt-reallocations`)
}
