import { PAYMENT_METHOD_LABELS } from "@/lib/paymentMethods"
import type { XlsxSheet } from "@/lib/excelExport"
import { groupExpenses } from "@/features/expenses/lib/expenseGroups"
import { expenseListSheet } from "@/features/expenses/lib/expenseExport"
import { penaltyKindLabel, type PenaltyJournalItem } from "@/features/reservations/api/penalties"
import type { Expense, FinanceSummary, Invoice, PaymentRecord } from "@/types/api"
import { tr } from "@/i18n"
import type { StaffReportRow } from "../api/financeStats"
import { invoiceStatusLabel, presenceSplit, staffReceived, workedLabel } from "./financeStats"
import { humanNote, purposeBadges, purposeTitle } from "./paymentPurpose"

/* Moliya sahifasining Excel hisoboti — tanlangan davr uchun bitta fayl:

   * "Umumiy" — sahifadagi kartalar (tushum, xarajat, sof natija, qarz ...);
   * "To'lov usullari" va "Xarajat toifalari" — sahifadagi yig'ma jadvallar;
   * "To'lovlar", "Hisob-fakturalar", "Xarajatlar", "Jarimalar" — davrning
     TO'LIQ ro'yxatlari (ekranda ular sahifalab ko'rsatiladi).

   Yig'ma raqamlar serverdan kelgan `summary` dan olinadi — ekrandagi bilan
   aynan bir xil. */

export interface MethodRow {
  key: string
  label: string
  pay: number
  shop: number
  income: number
  expense: number
  net: number
}

export interface FinanceExportData {
  from?: string
  to?: string
  summary: FinanceSummary
  methodRows: readonly MethodRow[]
  payments: readonly PaymentRecord[]
  invoices: readonly Invoice[]
  expenses: readonly Expense[]
  penalties: readonly PenaltyJournalItem[]
  /** Xodimlar hisoboti (ish vaqti va pul); berilmasa varaq chiqmaydi */
  staff?: readonly StaffReportRow[]
}

const day = (value?: string | null) => String(value || "").slice(0, 10) || null
const methodLabel = (code?: string | null) => PAYMENT_METHOD_LABELS[code || ""] || code || null

/** Kartalar: ko'rsatkich, summa va izoh. */
export function overviewSheet({ from, to, summary, methodRows }: Pick<FinanceExportData, "from" | "to" | "summary" | "methodRows">): XlsxSheet {
  const income = Number(summary.income || 0)
  const shop = Number(summary.shop_revenue || 0)
  const expense = Number(summary.expense_total || 0)
  const cash = methodRows.find((r) => r.key === "CASH")
  const penaltyCount = Number(summary.penalty_count || 0)
  const penaltyPaid = Number(summary.penalty_paid || 0)
  const row = (name: string, value: number | null, note: string | null = null) => ({ name, value, note })
  return {
    name: tr("Umumiy"),
    columns: [
      { key: "name", label: tr("Ko'rsatkich"), kind: "text" },
      // "number" — bu ustunda "Jami" qatori chiqmaydi (turli ko'rsatkichlar qo'shilmaydi)
      { key: "value", label: tr("Summa"), kind: "number" },
      { key: "note", label: tr("Izoh"), kind: "text" },
    ],
    rows: [
      row(tr("Hisobot davri"), null, from || to ? `${from || "..."} — ${to || "..."}` : tr("barcha davr")),
      row(tr("Tushum (to'lovlar)"), income, tr("{{payment_count}} ta to'lov", { payment_count: summary.payment_count })),
      row(tr("Do'kon tushumi"), shop, tr("{{shop_paid_count}} ta to'langan sotuv", { shop_paid_count: summary.shop_paid_count })),
      row(tr("Jami tushum"), income + shop),
      row(tr("Xarajatlar"), expense, tr("{{expense_count}} ta chiqim", { expense_count: summary.expense_count })),
      row(tr("Sof natija"), income + shop - expense, tr("jami tushum − xarajatlar")),
      row(tr("Naqd qoldiq"), cash?.net ?? 0, tr("naqd tushum {{income}} − naqd xarajat {{expense}}", {
        income: (cash?.income ?? 0).toLocaleString(),
        expense: (cash?.expense ?? 0).toLocaleString(),
      })),
      row(tr("Hisob-fakturalar"), Number(summary.invoice_total || 0), tr("{{invoice_count}} ta hujjat", { invoice_count: summary.invoice_count })),
      row(tr("Chegirma"), Number(summary.invoice_discount || 0), tr("hisob-fakturalar bo'yicha")),
      row(tr("To'langan"), Number(summary.invoice_paid || 0), tr("hisob-fakturalar bo'yicha")),
      row(tr("Qarzdorlik"), Number(summary.debt || 0), tr("to'lanmagan qoldiq")),
      row(tr("Do'kon qarzi (bronda)"), Number(summary.shop_debt || 0), tr("{{shop_debt_count}} ta to'lanmagan sotuv", { shop_debt_count: summary.shop_debt_count })),
      row(tr("Qaytarilgan"), Number(summary.refunds || 0), tr("tushumdan allaqachon ayirilgan")),
      row(
        tr("Jarimalar"),
        Number(summary.penalty_total || 0),
        penaltyPaid > 0
          ? tr("{{count}} ta jarima · to'langani {{paid}} So'm", { count: penaltyCount, paid: penaltyPaid.toLocaleString() })
          : tr("{{count}} ta jarima", { count: penaltyCount })
      ),
    ],
  }
}

/** Uch manba bir jadvalda: bron to'lovlari, do'kon savdosi va xarajatlar. */
export function methodsSheet(methodRows: readonly MethodRow[]): XlsxSheet {
  return {
    name: tr("To'lov usullari"),
    columns: [
      { key: "label", label: tr("To'lov turi"), kind: "text" },
      { key: "pay", label: tr("Bron to'lovlari"), kind: "money" },
      { key: "shop", label: tr("Do'kon"), kind: "money" },
      { key: "income", label: tr("Jami tushum"), kind: "money" },
      { key: "expense", label: tr("Xarajat"), kind: "money" },
      { key: "net", label: tr("Sof qoldiq"), kind: "money" },
    ],
    rows: methodRows.map(({ label, pay, shop, income, expense, net }) => ({ label, pay, shop, income, expense, net })),
  }
}

export function categoriesSheet(summary: FinanceSummary): XlsxSheet {
  return {
    name: tr("Xarajat toifalari"),
    columns: [
      { key: "name", label: tr("Kategoriya"), kind: "text" },
      { key: "count", label: tr("Soni"), kind: "number" },
      { key: "total", label: tr("Summa"), kind: "money" },
    ],
    rows: (summary.expense_categories ?? []).map((c) => ({ name: tr(c.name), count: c.count, total: c.total })),
  }
}

/** Davrda qabul qilingan to'lovlar (bron va do'kon); qaytarim — manfiy summa. */
export function paymentsSheet(payments: readonly PaymentRecord[]): XlsxSheet {
  return {
    name: tr("To'lovlar"),
    columns: [
      { key: "date", label: tr("Sana"), kind: "date" },
      { key: "time", label: tr("Vaqt"), kind: "datetime" },
      { key: "number", label: tr("Raqami"), kind: "text" },
      { key: "purpose", label: tr("Nima uchun"), kind: "text" },
      { key: "detail", label: tr("Tafsilot"), kind: "text" },
      { key: "reservation", label: tr("Bron"), kind: "text" },
      { key: "room", label: tr("Xona"), kind: "text" },
      { key: "guest", label: tr("Mehmon"), kind: "text" },
      { key: "method", label: tr("To'lov turi"), kind: "text" },
      { key: "amount", label: tr("Summa"), kind: "money" },
      { key: "user", label: tr("Qabul qildi"), kind: "text" },
      { key: "notes", label: tr("Izoh"), kind: "text" },
    ],
    rows: payments.map((p) => ({
      date: day(p.payment_date),
      time: p.created_at || null,
      number: p.payment_number || null,
      purpose: purposeBadges(p).map((b) => b.label).join(", ") || null,
      detail: purposeTitle(p),
      reservation: p.reservation_number || null,
      room: p.room_number || null,
      guest: p.guest_name || null,
      method: methodLabel(p.payment_method),
      amount: Number(p.amount || 0),
      user: p.created_by_name || null,
      notes: humanNote(p.notes) || p.reference || null,
    })),
  }
}

export function invoicesSheet(invoices: readonly Invoice[]): XlsxSheet {
  return {
    name: tr("Hisob-fakturalar"),
    columns: [
      { key: "number", label: tr("Raqami"), kind: "text" },
      { key: "date", label: tr("Sana"), kind: "date" },
      { key: "guest", label: tr("Mehmon"), kind: "text" },
      { key: "reservation", label: tr("Bron"), kind: "text" },
      { key: "room", label: tr("Xona"), kind: "text" },
      { key: "status", label: tr("Holati"), kind: "text" },
      { key: "discount", label: tr("Chegirma"), kind: "money" },
      { key: "total", label: tr("Jami"), kind: "money" },
      { key: "paid", label: tr("To'langan"), kind: "money" },
      { key: "remaining", label: tr("Qoldiq"), kind: "money" },
    ],
    rows: invoices.map((i) => ({
      number: i.invoice_number,
      date: day(i.invoice_date || i.created_at),
      guest: i.guest_name || null,
      reservation: i.reservation_number || null,
      room: i.room_number || null,
      status: invoiceStatusLabel(i.status),
      discount: Number(i.discount_amount || 0),
      total: Number(i.total_amount || 0),
      paid: Number(i.paid_amount || 0),
      remaining: Number(i.total_amount || 0) - Number(i.paid_amount || 0),
    })),
  }
}

export function penaltiesSheet(penalties: readonly PenaltyJournalItem[]): XlsxSheet {
  return {
    name: tr("Jarimalar"),
    columns: [
      { key: "time", label: tr("Sana"), kind: "datetime" },
      { key: "reservation", label: tr("Bron"), kind: "text" },
      { key: "room", label: tr("Xona"), kind: "text" },
      { key: "guest", label: tr("Mehmon"), kind: "text" },
      { key: "kind", label: tr("Turi"), kind: "text" },
      { key: "notes", label: tr("Izoh"), kind: "text" },
      { key: "user", label: tr("Kim yozdi"), kind: "text" },
      { key: "amount", label: tr("Summa"), kind: "money" },
    ],
    rows: penalties.map((p) => ({
      time: p.created_at || p.penalty_date || null,
      reservation: p.reservation_number || null,
      room: p.room_number || null,
      guest: p.guest_name || null,
      kind: penaltyKindLabel(String(p.kind)),
      notes: p.note || null,
      user: p.created_by_name || null,
      amount: Number(p.amount || 0),
    })),
  }
}

/** Xodimlar: ishlagan vaqti, qabul qilgan puli va chiqimi. */
const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100

export function staffSheet(staff: readonly StaffReportRow[]): XlsxSheet {
  return {
    name: tr("Xodimlar"),
    columns: [
      { key: "name", label: tr("Xodim"), kind: "text" },
      { key: "worked", label: tr("Ishlagan vaqt"), kind: "text" },
      // Soat o'nlik sonda (16.5) — ish haqi hisobi uchun; "Jami" chiqmaydi
      { key: "hours", label: tr("Soat"), kind: "number" },
      { key: "sessions", label: tr("Smenalar"), kind: "number" },
      { key: "online", label: tr("Online (soat)"), kind: "number" },
      { key: "offline", label: tr("Offline (soat)"), kind: "number" },
      { key: "payments", label: tr("Bron to'lovlari"), kind: "money" },
      { key: "shop", label: tr("Do'kon"), kind: "money" },
      { key: "other", label: tr("Boshqa kirim"), kind: "money" },
      { key: "received", label: tr("Jami qabul qildi"), kind: "money" },
      { key: "expense", label: tr("Chiqim"), kind: "money" },
    ],
    rows: staff.map((r) => ({
      name: r.name || tr("Noma'lum"),
      worked: workedLabel(r.worked_minutes),
      hours: hours(Number(r.worked_minutes || 0)),
      sessions: Number(r.session_count || 0),
      online: hours(presenceSplit(r).online),
      offline: hours(presenceSplit(r).offline),
      payments: Number(r.income || 0),
      shop: Number(r.shop || 0),
      other: Number(r.other_income || 0),
      received: staffReceived(r),
      expense: Number(r.expense || 0),
    })),
  }
}

/** Butun hisobot — varaqlar tartibi sahifadagi bo'limlar tartibida. */
export function financeSheets(data: FinanceExportData): XlsxSheet[] {
  return [
    overviewSheet(data),
    methodsSheet(data.methodRows),
    categoriesSheet(data.summary),
    paymentsSheet(data.payments),
    ...(data.staff?.length ? [staffSheet(data.staff)] : []),
    invoicesSheet(data.invoices),
    expenseListSheet(groupExpenses([...data.expenses])),
    penaltiesSheet(data.penalties),
  ]
}
