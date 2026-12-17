import { useSearchParams } from 'react-router-dom'

export function useHistoryParams() {
  const [params, setParams] = useSearchParams()
  const requestedPage = Number(params.get('page'))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const from = params.get('from') || ''
  const to = params.get('to') || ''

  function updateFilters(filters: Record<string, string>) {
    const next = new URLSearchParams(params)
    next.delete('page')
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  function changePage(nextPage: number) {
    const next = new URLSearchParams(params)
    if (nextPage > 1) next.set('page', String(nextPage))
    else next.delete('page')
    setParams(next)
    window.scrollTo(0, 0)
  }

  return {
    params,
    page,
    from,
    to,
    invalidRange: Boolean(from && to && from > to),
    updateFilters,
    changePage,
  }
}
