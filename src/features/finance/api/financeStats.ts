import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { isAxiosError } from "axios"

import { api } from "@/lib/api"

/* Moliya → To'lovlar va Hisob-fakturalar statistikasi.

   Server ro'yxat bilan BIR XIL shartlardan hisoblaydi (davr, qidiruv,
   filtrlar): jadvalda nima qolsa — statistika ham shundan
   (`finance_stats_service.py`).

   So'rov kalitlari ro'yxat kalitlari OSTIDA (`paymentsPage` / `invoicesPage`):
   to'lov qabul qilinsa yoki turi tahrirlansa ro'yxat bilan birga statistika
   ham yangilanadi — har joyga alohida yozish shart emas. */

export interface AmountCount {
  amount: number
  count: number
}

export interface PaymentStats {
  count: number
  /** Qaytarimlar ayirilgan */
  total: number
  income: number
  income_count: number
  refunds: number
  refund_count: number
  average: number
  largest: { amount: number; number: string | null; source: string; date: string | null } | null
  /** CASH / CARD / ONLINE / BANK_TRANSFER / MIXED / OTHER */
  methods: Array<{ key: string } & AmountCount>
  /** ROOM / PENALTY / SERVICE / OTHER / EXTRA / SHOP / REFUND (manfiy) */
  purposes: Array<{ key: string; amount: number }>
  sources: Partial<Record<"RESERVATION" | "SHOP", AmountCount>>
  /** Mehmon chiqib ketgandan keyin olingan to'lovlar */
  debt: AmountCount
  edited: number
  staff: Array<{ id: string; name: string | null } & AmountCount>
  staff_total: number
  days: Array<{ date: string } & AmountCount>
}

export interface InvoiceStats {
  count: number
  total: number
  paid: number
  remaining: number
  debt_count: number
  discount: number
  discount_count: number
  average: number
  /** Foiz; faol hujjat bo'lmasa null */
  collection_rate: number | null
  statuses: Array<{ status: string; count: number; total: number; remaining: number }>
  /** Qatorlar tarkibi: ROOM_CHARGE / PENALTY / SERVICE / ... */
  lines: Array<{ kind: string; amount: number }>
  /** 0_7 / 8_30 / 31_90 / 90_plus */
  aging: Array<{ bucket: string } & AmountCount>
  top_debts: Array<{
    id: string
    invoice_number: string
    invoice_date: string | null
    status: string
    total_amount: number
    remaining: number
    days: number | null
    reservation_number?: string | null
    guest_name?: string | null
    room_number?: string | null
  }>
}

type Params = Record<string, string | number | boolean | undefined>

const compact = (params: Params): Params =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== false))

/** Eski server (endpoint yo'q) yoki ruxsat yo'q — panel ko'rinmaydi */
export const statsUnavailable = (error: unknown): boolean =>
  isAxiosError(error) && [403, 404, 405, 422].includes(error.response?.status ?? 0)

const retry = (count: number, error: unknown) => !statsUnavailable(error) && count < 2

export const usePaymentStats = ({
  dateFrom,
  dateTo,
  search,
  filters,
  enabled = true,
}: {
  dateFrom?: string
  dateTo?: string
  search?: string
  /** `paymentFilterParams` — ro'yxat bilan bir xil */
  filters?: Params
  enabled?: boolean
}) => {
  const params = compact({
    date_from: dateFrom,
    date_to: dateTo,
    search: search?.trim() || undefined,
    include_shop: true,
    ...(filters ?? {}),
  })
  return useQuery({
    queryKey: ["paymentsPage", "stats", params],
    queryFn: async () => {
      const { data } = await api.get<PaymentStats>("/finance/payments/stats", { params })
      return data
    },
    enabled,
    retry,
    placeholderData: keepPreviousData,
  })
}

export const useInvoiceStats = ({
  dateFrom,
  dateTo,
  status,
  search,
  filters,
  enabled = true,
}: {
  dateFrom?: string
  dateTo?: string
  status?: string
  search?: string
  /** `invoiceFilterParams` — ro'yxat bilan bir xil */
  filters?: Params
  enabled?: boolean
}) => {
  const params = compact({
    date_from: dateFrom,
    date_to: dateTo,
    status: status || undefined,
    search: search?.trim() || undefined,
    ...(filters ?? {}),
  })
  return useQuery({
    queryKey: ["invoicesPage", "stats", params],
    queryFn: async () => {
      const { data } = await api.get<InvoiceStats>("/finance/invoices/stats", { params })
      return data
    },
    enabled,
    retry,
    placeholderData: keepPreviousData,
  })
}

/** Xodimlar hisoboti qatori (`/finance/by-staff?work=true`): kim necha soat
 *  ishlagan, qancha pul qabul qilgan va qancha chiqim qilgan. */
export interface StaffReportRow {
  user_id: string | null
  name: string | null
  /** Bron to'lovlari + do'kon, qaytarimlar ayirilgan */
  revenue: number
  /** Bron to'lovlari (qaytarimlar ayirilgan) */
  income: number
  payment_count: number
  refunds: number
  shop: number
  shop_count: number
  expense: number
  expense_count: number
  /** Smena sessiyalarining davrga tushgan qismi; eski serverda yo'q */
  worked_minutes?: number
  session_count?: number
  /** Boshqa kirimlar (Kirim-chiqim); eski serverda yo'q */
  other_income?: number
  other_income_count?: number
  /** Smena vaqtining online / offline qismi (daqiqa). Faqat xodimning birinchi
   *  faollik signalidan keyingi smena vaqti ajratiladi; eski serverda yo'q */
  online_minutes?: number
  offline_minutes?: number
  /** Davrdagi jami online vaqti (smenasiz ham) */
  presence_minutes?: number
  last_seen_at?: string | null
  online_now?: boolean
}

export interface StaffReport {
  items: StaffReportRow[]
  total: Pick<StaffReportRow, "revenue" | "income" | "shop" | "refunds" | "expense" | "worked_minutes" | "other_income" | "online_minutes" | "offline_minutes">
}

export const useStaffReport = (dateFrom?: string, dateTo?: string, enabled = true) => {
  const params = compact({ date_from: dateFrom, date_to: dateTo, work: true })
  return useQuery({
    // To'lovlar kaliti ostida: to'lov qabul qilinsa hisobot ham yangilanadi
    queryKey: ["paymentsPage", "staff-report", params],
    queryFn: async () => {
      const { data } = await api.get<StaffReport>("/finance/by-staff", { params })
      return data
    },
    enabled,
    retry,
    placeholderData: keepPreviousData,
  })
}
