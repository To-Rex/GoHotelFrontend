import { useMemo, useState } from "react"
import { ArrowDownLeft, ArrowUpRight, FileSpreadsheet, Info, Landmark, Loader2, Scale, Wallet } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useExpenseCategories } from "@/features/expenses/api/expenseCategories"
import { groupExpenses } from "@/features/expenses/lib/expenseGroups"
import { api } from "@/lib/api"
import { apiErrorMessage } from "@/lib/apiError"
import { downloadXlsx, exportErrorMessage, fetchAllRows, periodLabel } from "@/lib/excelExport"
import { paymentMethodLabel } from "@/lib/paymentMethods"
import { cn } from "@/lib/utils"
import type { Expense } from "@/types/api"
import { tr } from "@/i18n"
import { INCOMES_LIMIT, useCashFlow, type Income } from "../api/cashbook"
import {
  SOURCE_LABELS,
  activeDays,
  flowDays,
  flowSheets,
  flowTotals,
  isMarkedDay,
  journalRows,
  journalSheet,
} from "../lib/cashbook"
import { IncomeFormDialog } from "./IncomeFormDialog"

/* Kassa pul aylanmasi: davr boshidagi qoldiq → kirim → chiqim → oxirgi
   qoldiq, to'lov turlari va kunlar bo'yicha.

   Raqamlar Moliya sahifasi bilan bir xil manbadan: bron to'lovlari, do'kon
   savdosi, boshqa kirimlar, xarajatlar va qaytarimlar. Qoldiq — tizimdagi
   yozuvlardan yig'ilgan; haqiqiy pulga to'g'rilash uchun "Qoldiqni
   belgilash" (server: cash_flow_service). */

const fmt = (n: number) => Math.round(Number(n || 0)).toLocaleString()
const money = (n: number) => tr("{{total}} So'm", { total: fmt(n) })

export function FlowTab({
  dateFrom,
  dateTo,
  todayStr,
  canExport,
}: {
  dateFrom: string
  dateTo: string
  todayStr: string
  canExport: boolean
}) {
  const ranged = !!dateFrom && !!dateTo && dateFrom <= dateTo
  const { data: flow, isLoading, isFetching, isError, error } = useCashFlow(dateFrom, dateTo, ranged)

  // Tanlangan to'lov turi ("" — hammasi). Kassa = naqd, shuning uchun
  // naqd qator birinchi turadi va bir bosishda tanlanadi.
  const [method, setMethod] = useState("")
  const selected = flow?.methods.some((m) => m.method === method) ? method : ""

  const totals = useMemo(() => (flow ? flowTotals(flow, selected) : null), [flow, selected])
  const days = useMemo(() => (flow ? flowDays(flow, selected) : []), [flow, selected])
  const shownDays = useMemo(() => activeDays(days), [days])
  // Qoldig'i belgilangan kunlar — jadvalda kun boshi ajratib ko'rsatiladi
  const markedDates = useMemo(() => new Set(days.filter((_, i) => isMarkedDay(days, i)).map((d) => d.date)), [days])

  const [markOpen, setMarkOpen] = useState(false)
  const incomeCategories = useExpenseCategories(false, markOpen, "income").data?.items ?? []

  const [exporting, setExporting] = useState(false)
  const exportExcel = async () => {
    if (!flow) return
    setExporting(true)
    try {
      // Hisobotga davrning kirim-chiqim yozuvlari ham qo'shiladi
      const range = { date_from: dateFrom, date_to: dateTo }
      const [incomes, expenses] = await Promise.all([
        api.get<Income[]>("/cashbook/incomes", { params: { ...range, limit: INCOMES_LIMIT } }).then((r) => r.data ?? []),
        fetchAllRows<Expense>("/expenses/", range),
      ])
      await downloadXlsx(`${tr("Kassa pul aylanmasi")} ${periodLabel(dateFrom, dateTo)}`, [
        ...flowSheets(flow, selected),
        journalSheet(journalRows(incomes, groupExpenses(expenses))),
      ])
    } catch (err) {
      alert(exportErrorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  if (!ranged) {
    return (
      <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
        {tr("Pul aylanmasi uchun davrni tanlang: boshlanish sanasi tugash sanasidan oldin bo'lsin.")}
      </p>
    )
  }
  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    )
  }
  if (isError || !flow || !totals) {
    return (
      <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        {apiErrorMessage(error)}
      </p>
    )
  }

  const selectedRows = flow.methods.filter((m) => !selected || m.method === selected)
  const unanchored = selectedRows.filter((m) => !m.anchor_date)
  const anchoredSince = selectedRows.length === 1 ? selectedRows[0].anchor_date : null
  // Tuzatish ustuni faqat kerak bo'lganda: usiz qator "yig'ilmay" qolardi
  const hasAdjustment = selectedRows.some((m) => m.adjustment !== 0)
  const signed = (n: number) => (n === 0 ? "0" : `${n > 0 ? "+" : "−"}${fmt(Math.abs(n))}`)

  const cards = [
    { label: tr("Dastlabki qoldiq"), value: totals.opening, sub: tr("{{date}} kun boshida", { date: flow.date_from }), icon: Landmark, tone: "bg-slate-100 text-slate-600", text: "text-gray-900" },
    { label: tr("Kirim"), value: totals.inflow, sub: tr("davr ichida kelgan pul"), icon: ArrowDownLeft, tone: "bg-emerald-50 text-emerald-600", text: "text-emerald-700" },
    { label: tr("Chiqim"), value: totals.outflow, sub: tr("davr ichida chiqqan pul"), icon: ArrowUpRight, tone: "bg-red-50 text-red-600", text: "text-red-600" },
    { label: tr("Oxirgi qoldiq"), value: totals.closing, sub: tr("{{date}} kun oxirida", { date: flow.date_to }), icon: Wallet, tone: "bg-primary-50 text-primary-600", text: totals.closing < 0 ? "text-red-600" : "text-gray-900" },
  ]

  const inflowRows = [
    { name: SOURCE_LABELS.payments, total: flow.sources.payments.total, count: flow.sources.payments.count },
    { name: SOURCE_LABELS.shop, total: flow.sources.shop.total, count: flow.sources.shop.count },
    ...flow.income_categories.map((c) => ({ name: `${SOURCE_LABELS.other}: ${tr(c.name)}`, total: c.total, count: c.count })),
  ].filter((r) => r.total !== 0)
  const outflowRows = [
    ...flow.expense_categories.map((c) => ({ name: tr(c.name), total: c.total, count: c.count })),
    { name: SOURCE_LABELS.refunds, total: flow.sources.refunds.total, count: flow.sources.refunds.count },
  ].filter((r) => r.total !== 0)

  const th = "px-3 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-gray-400"
  const td = "px-3 py-2 text-right tabular-nums"

  return (
    <div className="space-y-4">
      {/* To'lov turi va amallar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[{ method: "" }, ...flow.methods].map((m) => (
            <button
              key={m.method || "all"}
              type="button"
              onClick={() => setMethod(m.method)}
              aria-pressed={selected === m.method}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                selected === m.method
                  ? "border-primary-600 bg-primary-50 text-primary-700"
                  : "border-gray-200 text-gray-600 hover:bg-gray-50"
              )}
            >
              {m.method ? (m.method === "CASH" ? tr("Kassa (naqd)") : paymentMethodLabel(m.method)) : tr("Barcha to'lov turlari")}
            </button>
          ))}
          {isFetching && <Loader2 className="ml-1 h-4 w-4 animate-spin self-center text-gray-400" />}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setMarkOpen(true)} title={tr("Haqiqiy qoldiqni kiritish — hisob shu kundan davom etadi")}>
            <Scale className="mr-2 h-4 w-4" />
            {tr("Qoldiqni belgilash")}
          </Button>
          {canExport && (
            <Button
              variant="outline"
              onClick={exportExcel}
              disabled={exporting}
              title={tr("Pul aylanmasi hisobotini Excel fayliga yuklab olish: qoldiqlar, kunlar, kirim va chiqim tarkibi, yozuvlar")}
            >
              {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />}
              {tr("Excelga yuklash")}
            </Button>
          )}
        </div>
      </div>

      {/* Dastlabki qoldiq → kirim → chiqim → oxirgi qoldiq */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border bg-white px-4 py-3">
            <div className="flex items-center gap-2">
              <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", c.tone)}>
                <c.icon className="h-4 w-4" />
              </span>
              <p className="text-xs font-medium text-gray-500">{c.label}</p>
            </div>
            <p className={cn("mt-2 truncate text-xl font-bold tabular-nums", c.text)}>{money(c.value)}</p>
            <p className="text-[11px] text-gray-400">{c.sub}</p>
          </div>
        ))}
      </div>

      {totals.adjustment !== 0 && (
        <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <Scale className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          {tr("Davr ichida qoldiq belgilangan: hisobdagi qoldiq haqiqiysiga to'g'rilandi, farq {{amount}} So'm. Shuning uchun oxirgi qoldiq = dastlabki + kirim − chiqim + tuzatish.", {
            amount: signed(totals.adjustment),
          })}
        </p>
      )}
      {unanchored.length > 0 ? (
        <p className="flex items-start gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          {tr("Qoldiq tizimga kiritilgan barcha kirim va chiqimlardan hisoblangan ({{methods}}). Kassadagi haqiqiy pul bilan farq qilsa — «Qoldiqni belgilash» orqali haqiqiy summani kiriting, hisob shu kundan davom etadi.", {
            methods: unanchored.map((m) => paymentMethodLabel(m.method)).join(", "),
          })}
        </p>
      ) : (
        anchoredSince && (
          <p className="text-[11px] text-gray-400">
            {tr("Qoldiq {{date}} kuni belgilangan summadan hisoblanmoqda.", { date: anchoredSince })}
          </p>
        )
      )}

      {/* To'lov turlari bo'yicha */}
      <div className="overflow-hidden rounded-xl border bg-white">
        <div className="border-b px-4 py-2.5">
          <h3 className="text-sm font-semibold text-gray-900">{tr("To'lov turlari bo'yicha")}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b bg-gray-50/60">
                <th className={cn(th, "text-left")}>{tr("To'lov turi")}</th>
                <th className={th}>{tr("Dastlabki qoldiq")}</th>
                <th className={th}>{SOURCE_LABELS.payments}</th>
                <th className={th}>{SOURCE_LABELS.shop}</th>
                <th className={th}>{SOURCE_LABELS.other}</th>
                <th className={th}>{SOURCE_LABELS.expenses}</th>
                <th className={th}>{SOURCE_LABELS.refunds}</th>
                {hasAdjustment && <th className={th}>{tr("Qoldiq tuzatishi")}</th>}
                <th className={th}>{tr("Oxirgi qoldiq")}</th>
              </tr>
            </thead>
            <tbody>
              {selectedRows.map((m) => (
                <tr key={m.method} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium text-gray-900">
                    {m.method === "CASH" ? tr("Kassa (naqd)") : paymentMethodLabel(m.method)}
                  </td>
                  <td className={td}>{fmt(m.opening)}</td>
                  <td className={cn(td, "text-emerald-700")}>{m.payments ? `+${fmt(m.payments)}` : "—"}</td>
                  <td className={cn(td, "text-emerald-700")}>{m.shop ? `+${fmt(m.shop)}` : "—"}</td>
                  <td className={cn(td, "text-emerald-700")}>{m.other ? `+${fmt(m.other)}` : "—"}</td>
                  <td className={cn(td, "text-red-600")}>{m.expenses ? `−${fmt(m.expenses)}` : "—"}</td>
                  <td className={cn(td, "text-red-600")}>{m.refunds ? `−${fmt(m.refunds)}` : "—"}</td>
                  {hasAdjustment && <td className={cn(td, "text-amber-700")}>{m.adjustment ? signed(m.adjustment) : "—"}</td>}
                  <td className={cn(td, "font-semibold", m.closing < 0 ? "text-red-600" : "text-gray-900")}>{fmt(m.closing)}</td>
                </tr>
              ))}
              {selectedRows.length > 1 && (
                <tr className="bg-gray-50/60 font-semibold">
                  <td className="px-3 py-2 text-gray-900">{tr("Jami")}</td>
                  <td className={td}>{fmt(totals.opening)}</td>
                  <td className={cn(td, "text-emerald-700")}>{fmt(totals.payments)}</td>
                  <td className={cn(td, "text-emerald-700")}>{fmt(totals.shop)}</td>
                  <td className={cn(td, "text-emerald-700")}>{fmt(totals.other)}</td>
                  <td className={cn(td, "text-red-600")}>{fmt(totals.expenses)}</td>
                  <td className={cn(td, "text-red-600")}>{fmt(totals.refunds)}</td>
                  {hasAdjustment && <td className={cn(td, "text-amber-700")}>{signed(totals.adjustment)}</td>}
                  <td className={td}>{fmt(totals.closing)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Kirim va chiqim tarkibi — butun davr, barcha to'lov turlari */}
      <div className="grid gap-4 lg:grid-cols-2">
        {[
          { title: tr("Kirim tarkibi"), rows: inflowRows, sign: "+", tone: "text-emerald-700", empty: tr("Davrda kirim yo'q") },
          { title: tr("Chiqim tarkibi"), rows: outflowRows, sign: "−", tone: "text-red-600", empty: tr("Davrda chiqim yo'q") },
        ].map((block) => {
          const sum = block.rows.reduce((s, r) => s + r.total, 0)
          return (
            <div key={block.title} className="rounded-xl border bg-white">
              <div className="flex items-center justify-between border-b px-4 py-2.5">
                <h3 className="text-sm font-semibold text-gray-900">{block.title}</h3>
                <span className={cn("text-sm font-semibold tabular-nums", block.tone)}>{money(sum)}</span>
              </div>
              {block.rows.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-gray-400">{block.empty}</p>
              ) : (
                <ul className="divide-y">
                  {block.rows.map((r) => (
                    <li key={r.name} className="px-4 py-2">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate text-gray-700">
                          {r.name} <span className="text-xs text-gray-400">· {r.count}</span>
                        </span>
                        <span className={cn("flex-shrink-0 font-medium tabular-nums", block.tone)}>
                          {block.sign}
                          {fmt(r.total)}
                        </span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-gray-100">
                        <div
                          className={cn("h-full rounded-full", block.sign === "+" ? "bg-emerald-400" : "bg-red-400")}
                          style={{ width: `${sum > 0 ? Math.max(2, (r.total / sum) * 100) : 0}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
      {selected && (
        <p className="-mt-2 text-[11px] text-gray-400">
          {tr("Kirim va chiqim tarkibi barcha to'lov turlari bo'yicha ko'rsatilgan.")}
        </p>
      )}

      {/* Kunlar bo'yicha */}
      <div className="overflow-hidden rounded-xl border bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
          <h3 className="text-sm font-semibold text-gray-900">{tr("Kunlar bo'yicha")}</h3>
          <span className="text-[11px] text-gray-400">
            {tr("Harakat bo'lmagan kunlar ko'rsatilmaydi (Excel faylida hamma kunlar bor)")}
          </span>
        </div>
        {shownDays.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-gray-400">{tr("Tanlangan davrda pul harakati yo'q")}</p>
        ) : (
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="sticky top-0 bg-gray-50">
                <tr className="border-b">
                  <th className={cn(th, "text-left")}>{tr("Sana")}</th>
                  <th className={th}>{tr("Dastlabki qoldiq")}</th>
                  <th className={th}>{tr("Kirim")}</th>
                  <th className={th}>{tr("Chiqim")}</th>
                  <th className={th}>{tr("Oxirgi qoldiq")}</th>
                </tr>
              </thead>
              <tbody>
                {shownDays.map((d) => (
                  <tr key={d.date} className="border-b last:border-0">
                    <td className="whitespace-nowrap px-3 py-2 text-gray-700">{d.date}</td>
                    <td
                      className={cn(td, markedDates.has(d.date) ? "font-semibold text-amber-700" : "text-gray-600")}
                      title={markedDates.has(d.date) ? tr("Shu kuni qoldiq belgilangan") : undefined}
                    >
                      {markedDates.has(d.date) ? "= " : ""}
                      {fmt(d.opening)}
                    </td>
                    <td className={cn(td, "text-emerald-700")}>{d.inflow ? `+${fmt(d.inflow)}` : "—"}</td>
                    <td className={cn(td, "text-red-600")}>{d.outflow ? `−${fmt(d.outflow)}` : "—"}</td>
                    <td className={cn(td, "font-semibold", d.closing < 0 ? "text-red-600" : "text-gray-900")}>{fmt(d.closing)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <IncomeFormDialog
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        kind="OPENING"
        categories={incomeCategories}
        todayStr={todayStr}
        defaultMethod={selected || "CASH"}
      />
    </div>
  )
}
