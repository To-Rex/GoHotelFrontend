import { canonicalMethod, paymentMethodLabel } from "@/lib/paymentMethods"
import type { XlsxSheet } from "@/lib/excelExport"
import type { Accessor } from "@/lib/tableState"
import type { Expense } from "@/types/api"
import { tr } from "@/i18n"
import { categoryOf } from "@/features/expenses/lib/expenseFilters"
import { partsLabel, type ExpenseGroup } from "@/features/expenses/lib/expenseGroups"
import type { CashFlow, FlowMethod, Income } from "../api/cashbook"

/* Kirim-chiqim jurnali va pul aylanmasi — sof hisob (ekran va Excel bir
   xil funksiyalardan foydalanadi).

   Jurnal: kirimlar (`incomes`) va chiqimlar (xarajatlar) BITTA ro'yxatda.
   Qisman to'langan xarajat — bitta qator (expenseGroups). "Qoldiqni
   belgilash" yozuvi ham ko'rinadi, lekin pul harakati emas: yig'indilarga
   kirmaydi. */

export type RowType = "in" | "out" | "mark"

export interface JournalRow {
  key: string
  type: RowType
  /** yyyy-MM-dd */
  date: string
  title: string
  /** Toifa nomi (tarjimasiz); belgi qatorida — null */
  category: string | null
  /** Ekrandagi to'lov turi ("Naqd pul" yoki bo'laklar bilan) */
  method: string
  /** Kanonik to'lov turlari — filtr uchun (qisman to'lovda bir nechta) */
  methodKeys: string[]
  amount: number
  /** Ishorali summa: kirim +, chiqim −, belgi 0 */
  signed: number
  notes: string | null
  user: string | null
  createdAt: string | null
  /** O'chirish uchun: kirim yoki xarajat (bo'lakning) id si */
  id: string
}

const day = (value?: string | null) => String(value || "").slice(0, 10)

export function incomeRow(income: Income): JournalRow {
  const mark = income.kind === "OPENING"
  return {
    key: `i:${income.id}`,
    type: mark ? "mark" : "in",
    date: day(income.income_date),
    title: mark ? tr("Qoldiqni belgilash") : income.title,
    category: mark ? null : (income.category || "").trim() || /* i18n:skip */ "Boshqa",
    method: paymentMethodLabel(income.payment_method),
    methodKeys: [canonicalMethod(income.payment_method)],
    amount: Number(income.amount || 0),
    signed: mark ? 0 : Number(income.amount || 0),
    notes: income.notes || null,
    user: income.created_by_name || null,
    createdAt: income.created_at || null,
    id: income.id,
  }
}

export function expenseRow(group: ExpenseGroup<Expense>): JournalRow {
  const e = group.main
  return {
    key: `e:${group.key}`,
    type: "out",
    date: day(e.expense_date),
    title: e.title,
    category: categoryOf(e),
    method: group.isSplit ? partsLabel(group) : paymentMethodLabel(e.payment_method),
    methodKeys: [...new Set(group.parts.map((p) => canonicalMethod(p.payment_method)))],
    amount: group.amount,
    signed: -group.amount,
    notes: e.notes || null,
    user: e.created_by_name || null,
    createdAt: e.created_at || null,
    id: e.id,
  }
}

/** Bitta ro'yxat: yangi sana birinchi, bir kunda — keyin kiritilgani birinchi. */
export function journalRows(
  incomes: readonly Income[],
  expenses: ReadonlyArray<ExpenseGroup<Expense>>
): JournalRow[] {
  return [...incomes.map(incomeRow), ...expenses.map(expenseRow)].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.createdAt || "").localeCompare(a.createdAt || "")
  )
}

export interface JournalFilters {
  type: "all" | "in" | "out"
  /** Kanonik to'lov turi yoki "" (hammasi) */
  method: string
}

export const EMPTY_JOURNAL_FILTERS: JournalFilters = { type: "all", method: "" }

export function applyJournalFilters(rows: readonly JournalRow[], filters: JournalFilters): JournalRow[] {
  return rows.filter((row) => {
    // Belgi — kirim ham, chiqim ham emas: faqat "Hammasi"da ko'rinadi
    if (filters.type !== "all" && row.type !== filters.type) return false
    if (filters.method && !row.methodKeys.includes(filters.method)) return false
    return true
  })
}

export interface JournalTotals {
  inflow: number
  outflow: number
  net: number
  inCount: number
  outCount: number
}

export function journalTotals(rows: readonly JournalRow[]): JournalTotals {
  const totals = { inflow: 0, outflow: 0, net: 0, inCount: 0, outCount: 0 }
  for (const row of rows) {
    if (row.type === "in") {
      totals.inflow += row.amount
      totals.inCount += 1
    } else if (row.type === "out") {
      totals.outflow += row.amount
      totals.outCount += 1
    }
  }
  totals.net = totals.inflow - totals.outflow
  return totals
}

export const JOURNAL_SEARCH: Array<Accessor<JournalRow>> = [
  (r) => r.title,
  (r) => (r.category ? tr(r.category) : ""),
  (r) => r.notes,
  (r) => r.user,
  (r) => r.method,
  (r) => r.amount,
]

export const JOURNAL_SORT: Record<string, Accessor<JournalRow>> = {
  date: (r) => `${r.date} ${r.createdAt || ""}`,
  title: (r) => r.title,
  category: (r) => (r.category ? tr(r.category) : ""),
  method: (r) => r.method,
  amount: (r) => r.signed,
  user: (r) => r.user,
}

export const TYPE_LABELS: Record<RowType, string> = {
  in: tr("Kirim"),
  out: tr("Chiqim"),
  mark: tr("Qoldiq"),
}

/** Jurnalning Excel varag'i — ekrandagi ro'yxat (filtr va saralash bilan). */
export function journalSheet(rows: readonly JournalRow[]): XlsxSheet {
  return {
    name: tr("Kirim-chiqim"),
    columns: [
      { key: "date", label: tr("Sana"), kind: "date" },
      { key: "type", label: tr("Turi"), kind: "text" },
      { key: "title", label: tr("Nomi"), kind: "text" },
      { key: "category", label: tr("Kategoriya"), kind: "text" },
      { key: "method", label: tr("To'lov turi"), kind: "text" },
      { key: "inflow", label: tr("Kirim"), kind: "money" },
      { key: "outflow", label: tr("Chiqim"), kind: "money" },
      { key: "notes", label: tr("Izoh"), kind: "text" },
      { key: "user", label: tr("Kim kiritgan"), kind: "text" },
      { key: "created", label: tr("Kiritilgan vaqt"), kind: "datetime" },
    ],
    rows: rows.map((r) => ({
      date: r.date || null,
      type: TYPE_LABELS[r.type],
      title: r.title,
      category: r.category ? tr(r.category) : null,
      method: r.method,
      inflow: r.type === "in" ? r.amount : null,
      outflow: r.type === "out" ? r.amount : null,
      // Belgi summasi yig'indiga aralashmasin — izohda turadi
      notes: r.type === "mark" ? [`${r.amount.toLocaleString()} ${tr("So'm")}`, r.notes].filter(Boolean).join(" · ") : r.notes,
      user: r.user,
      created: r.createdAt,
    })),
  }
}

/* ------------------------------------------------------ pul aylanmasi -- */

export type FlowTotals = Omit<FlowMethod, "method" | "anchor_date">

const FLOW_FIELDS = [
  "opening", "payments", "shop", "other", "expenses", "refunds", "inflow", "outflow", "adjustment", "closing",
] as const

/** Tanlangan to'lov turi (yoki hammasi — "") bo'yicha davr yig'masi. */
export function flowTotals(flow: Pick<CashFlow, "methods">, method = ""): FlowTotals {
  const totals = Object.fromEntries(FLOW_FIELDS.map((k) => [k, 0])) as FlowTotals
  for (const row of flow.methods) {
    if (method && row.method !== method) continue
    for (const k of FLOW_FIELDS) totals[k] += Number(row[k] || 0)
  }
  return totals
}

export interface FlowDay {
  date: string
  opening: number
  inflow: number
  outflow: number
  closing: number
}

/** Kunlar bo'yicha qoldiq va harakat — tanlangan to'lov turi yoki hammasi. */
export function flowDays(flow: Pick<CashFlow, "days">, method = ""): FlowDay[] {
  return flow.days.map((d) => {
    const out = { date: d.date, opening: 0, inflow: 0, outflow: 0, closing: 0 }
    for (const row of d.rows) {
      if (method && row.method !== method) continue
      out.opening += row.opening
      out.inflow += row.inflow
      out.outflow += row.outflow
      out.closing += row.closing
    }
    return out
  })
}

/** Kun boshidagi qoldiq oldingi kun oxiridan farq qiladi — shu kuni qoldiq
 *  belgilangan ("Qoldiqni belgilash"). */
export const isMarkedDay = (days: readonly FlowDay[], index: number): boolean =>
  index > 0 && Math.abs(days[index].opening - days[index - 1].closing) >= 0.005

/** Ekranda ko'rsatiladigan kunlar: harakati bor yoki qoldig'i belgilangan
 *  (bo'sh kunlar jadvalni cho'zmasin). */
export const activeDays = (days: readonly FlowDay[]): FlowDay[] =>
  days.filter((d, i) => d.inflow !== 0 || d.outflow !== 0 || isMarkedDay(days, i))

export const SOURCE_LABELS = {
  payments: tr("Bron to'lovlari"),
  shop: tr("Do'kon"),
  other: tr("Boshqa kirimlar"),
  expenses: tr("Xarajatlar"),
  refunds: tr("Qaytarimlar"),
} as const

/** Pul aylanmasining Excel varaqlari: to'lov turlari, kunlar, kirim va chiqim tarkibi. */
export function flowSheets(flow: CashFlow, method = ""): XlsxSheet[] {
  const rows = flow.methods.filter((m) => !method || m.method === method)
  const hasAdjustment = rows.some((m) => m.adjustment !== 0)
  return [
    {
      name: tr("Pul aylanmasi"),
      columns: [
        { key: "method", label: tr("To'lov turi"), kind: "text" },
        { key: "opening", label: tr("Dastlabki qoldiq"), kind: "money" },
        { key: "payments", label: SOURCE_LABELS.payments, kind: "money" },
        { key: "shop", label: SOURCE_LABELS.shop, kind: "money" },
        { key: "other", label: SOURCE_LABELS.other, kind: "money" },
        { key: "inflow", label: tr("Jami kirim"), kind: "money" },
        { key: "expenses", label: SOURCE_LABELS.expenses, kind: "money" },
        { key: "refunds", label: SOURCE_LABELS.refunds, kind: "money" },
        { key: "outflow", label: tr("Jami chiqim"), kind: "money" },
        ...(hasAdjustment ? [{ key: "adjustment", label: tr("Qoldiq tuzatishi"), kind: "money" as const }] : []),
        { key: "closing", label: tr("Oxirgi qoldiq"), kind: "money" },
      ],
      rows: rows.map((m) => ({
        method: paymentMethodLabel(m.method),
        opening: m.opening, payments: m.payments, shop: m.shop, other: m.other, inflow: m.inflow,
        expenses: m.expenses, refunds: m.refunds, outflow: m.outflow,
        ...(hasAdjustment ? { adjustment: m.adjustment } : {}),
        closing: m.closing,
      })),
    },
    {
      name: tr("Kunlar bo'yicha"),
      columns: [
        { key: "date", label: tr("Sana"), kind: "date" },
        // Qoldiqlar "son": kunlar bo'yicha qo'shilmaydi ("Jami" faqat kirim/chiqimga)
        { key: "opening", label: tr("Dastlabki qoldiq"), kind: "number" },
        { key: "inflow", label: tr("Kirim"), kind: "money" },
        { key: "outflow", label: tr("Chiqim"), kind: "money" },
        { key: "closing", label: tr("Oxirgi qoldiq"), kind: "number" },
      ],
      rows: flowDays(flow, method).map((d) => ({ ...d })),
    },
    {
      name: tr("Kirim tarkibi"),
      columns: [
        { key: "name", label: tr("Manba"), kind: "text" },
        { key: "count", label: tr("Soni"), kind: "number" },
        { key: "total", label: tr("Summa"), kind: "money" },
      ],
      rows: [
        { name: SOURCE_LABELS.payments, count: flow.sources.payments.count, total: flow.sources.payments.total },
        { name: SOURCE_LABELS.shop, count: flow.sources.shop.count, total: flow.sources.shop.total },
        ...flow.income_categories.map((c) => ({
          name: `${SOURCE_LABELS.other}: ${tr(c.name)}`, count: c.count, total: c.total,
        })),
      ],
    },
    {
      name: tr("Chiqim tarkibi"),
      columns: [
        { key: "name", label: tr("Kategoriya"), kind: "text" },
        { key: "count", label: tr("Soni"), kind: "number" },
        { key: "total", label: tr("Summa"), kind: "money" },
      ],
      rows: [
        ...flow.expense_categories.map((c) => ({ name: tr(c.name), count: c.count, total: c.total })),
        ...(flow.sources.refunds.total
          ? [{ name: SOURCE_LABELS.refunds, count: flow.sources.refunds.count, total: flow.sources.refunds.total }]
          : []),
      ],
    },
  ]
}

/* Standart kirim toifalari — serverdagi DEFAULT_INCOME_CATEGORIES bilan bir
   xil. Ekranda tr(nom) bilan tarjima qilinadi; ro'yxat tarjima tekshiruvi
   uchun turadi. */
// i18n:keys
export const DEFAULT_INCOME_CATEGORY_NAMES = [
  "Kassaga pul kiritish",
  "Qo'shimcha xizmatlar",
  "Ijara",
  "Qarz qaytarildi",
  "Ta'sischi mablag'i",
  "Boshqa",
] as const
