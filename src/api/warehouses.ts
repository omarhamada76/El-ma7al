import { api } from './client'
import type { Warehouse } from '@/types/api'

export async function getWarehouses(): Promise<Warehouse[]> {
  const res = await api.get<Warehouse[] | { data: Warehouse[] }>('/warehouses')
  return Array.isArray(res) ? res : (res as { data: Warehouse[] }).data ?? []
}

export async function createWarehouse(body: {
  name_ar: string
  name_en?: string | null
}): Promise<Warehouse> {
  return api.post<Warehouse>('/warehouses', body)
}

export async function deleteWarehouse(id: number): Promise<{
  deleted_id: number
  replacement_id: number
}> {
  return api.delete(`/warehouses/${id}`)
}
