import { create } from 'zustand'

export const GLOBAL_WAREHOUSE_KEY = 'business-dashboard-global-warehouse'

interface WarehouseStore {
  activeWarehouseId: string | null
  setActiveWarehouseId: (id: string | null) => void
}

export const useWarehouseStore = create<WarehouseStore>((set) => ({
  activeWarehouseId: localStorage.getItem(GLOBAL_WAREHOUSE_KEY),
  setActiveWarehouseId: (id) => {
    if (id) localStorage.setItem(GLOBAL_WAREHOUSE_KEY, id)
    else localStorage.removeItem(GLOBAL_WAREHOUSE_KEY)
    set({ activeWarehouseId: id })
  },
}))
