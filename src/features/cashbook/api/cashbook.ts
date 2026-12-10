import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api } from "@/lib/api"

/* Kirim-chiqim va kassa pul aylanmasi (Moliya → Kirim-chiqim).

   KIRIM — bron to'lovi va do'kon savdosidan tashqari kelgan pul; naqd
   kirim kirituvchining smena kassasiga qo'shiladi. CHIQIM — mavjud
   xarajatlarning o'zi (`/expenses`), bu yerda takrorlanmaydi.
   Qoidalar backendda: `income_service.py`, `cash_flow_service.py`. */

/** INCOME — kirim; OPENING — qoldiqni belgilash (pul harakati emas) */
export type IncomeKind = "INCOME" | "OPENING"

export interface Income {
  id: string
  hotel_id: string
  branch_id?: string | null
  kind: IncomeKind
  title: string
  category?: string | null
  amount: number
  payment_method: string
  /** yyyy-MM-dd */
  income_date: string
  notes?: string | null
  created_by: string
  created_by_name?: string | null
  created_at?: string | null
}

export interface IncomePayload {
  kind?: IncomeKind
  title?: string
  amount: number
  category?: string | null
  payment_method: string
  income_date?: string
  notes?: string | null
}

/** Pul aylanmasining bitta to'lov turi bo'yicha qatori */
export interface FlowMethod {
  method: string
  opening: number
  payments: number
  shop: number
  other: number
  expenses: number
  refunds: number
  inflow: number
  outflow: number
  /** Davr ichida "qoldiqni belgilash" tufayli tuzatish (odatda 0) */
  adjustment: number
  closing: number
  /** Qoldiq qaysi belgidan sanalmoqda; null — barcha yozuvlardan */
  anchor_date: string | null
}

export interface FlowDayRow {
  method: string
  opening: number
  inflow: number
  outflow: number
  closing: number
}

export interface FlowCategory {
  name: string
  total: number
  count: number
}

export type FlowSourceKey = "payments" | "shop" | "other" | "expenses" | "refunds"

export interface CashFlow {
  date_from: string
  date_to: string
  methods: FlowMethod[]
  /** Har kun; `rows` — faqat qoldig'i yoki harakati bor to'lov turlari */
  days: Array<{ date: string; rows: FlowDayRow[] }>
  sources: Record<FlowSourceKey, { total: number; count: number }>
  income_categories: FlowCategory[]
  expense_categories: FlowCategory[]
}

/** Bitta so'rovda olinadigan kirimlar chegarasi (server: le=1000) */
export const INCOMES_LIMIT = 1000

export const useIncomes = (dateFrom?: string, dateTo?: string, enabled = true) =>
  useQuery({
    queryKey: ["incomes", dateFrom, dateTo],
    queryFn: async () => {
      const { data } = await api.get<Income[]>("/cashbook/incomes", {
        params: { date_from: dateFrom || undefined, date_to: dateTo || undefined, limit: INCOMES_LIMIT },
      })
      return Array.isArray(data) ? data : []
    },
    enabled,
    placeholderData: keepPreviousData,
  })

/** Pul aylanmasi — ikkala sana ham kerak (davr ko'pi bilan bir yil). */
export const useCashFlow = (dateFrom: string, dateTo: string, enabled = true) =>
  useQuery({
    queryKey: ["cashFlow", dateFrom, dateTo],
    queryFn: async () => {
      const { data } = await api.get<CashFlow>("/cashbook/flow", {
        params: { date_from: dateFrom, date_to: dateTo },
      })
      return data
    },
    enabled: enabled && !!dateFrom && !!dateTo && dateFrom <= dateTo,
    placeholderData: keepPreviousData,
  })

/* Kirim o'zgarsa yangilanadigan ma'lumotlar: ro'yxat, pul aylanmasi, smena
   kassasi (naqd kirim kassaga qo'shiladi), kassa sharhi va smena tarixi,
   kirim toifalarining ishlatilish soni. */
const INCOME_AFFECTED_KEYS = [
  ["incomes"],
  ["cashFlow"],
  ["shiftExpectedCash"],
  ["cashOverview"],
  ["shiftHistory"],
  ["expenseCategories"],
]

function useInvalidateIncomes() {
  const qc = useQueryClient()
  return () => {
    for (const queryKey of INCOME_AFFECTED_KEYS) qc.invalidateQueries({ queryKey })
  }
}

export const useCreateIncome = () => {
  const invalidate = useInvalidateIncomes()
  return useMutation({
    mutationFn: async (payload: IncomePayload) => {
      const { data } = await api.post<Income>("/cashbook/incomes", payload)
      return data
    },
    onSuccess: invalidate,
  })
}

export const useDeleteIncome = () => {
  const invalidate = useInvalidateIncomes()
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/cashbook/incomes/${id}`)
    },
    onSuccess: invalidate,
  })
}
