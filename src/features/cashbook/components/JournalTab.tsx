import { useMemo, useState } from "react"
import { FileSpreadsheet, FilterX, Loader2, Plus, Scale, Tags, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SortableHead, TablePager, TableSearch } from "@/components/ui/table-tools"
import { useExpenseCategories } from "@/features/expenses/api/expenseCategories"
import { EXPENSES_LIMIT, useDeleteExpense, useExpenses } from "@/features/expenses/api/expenses"
import { CategoryChip } from "@/features/expenses/components/CategoryChip"
import { ExpenseCategoriesDialog } from "@/features/expenses/components/ExpenseCategoriesDialog"
import { ExpenseFormDialog } from "@/features/expenses/components/ExpenseFormDialog"
import { groupExpenses } from "@/features/expenses/lib/expenseGroups"
import { apiErrorMessage } from "@/lib/apiError"
import { downloadXlsx, exportErrorMessage, periodLabel } from "@/lib/excelExport"
import { PAYMENT_METHODS } from "@/lib/paymentMethods"
import { usePermissions } from "@/lib/permissions"
import { initialTableState, setSearch, tableView, toggleSort, type TableState } from "@/lib/tableState"
import { cn } from "@/lib/utils"
import { useAuthStore } from "@/store/auth"
import { tr } from "@/i18n"
import { INCOMES_LIMIT, useDeleteIncome, useIncomes } from "../api/cashbook"
import {
  EMPTY_JOURNAL_FILTERS,
  JOURNAL_SEARCH,
  JOURNAL_SORT,
  TYPE_LABELS,
  applyJournalFilters,
  journalRows,
  journalSheet,
  journalTotals,
  type JournalFilters,
  type JournalRow,
  type RowType,
} from "../lib/cashbook"
import { IncomeFormDialog } from "./IncomeFormDialog"

/* Kirim-chiqim jurnali: kirimlar va chiqimlar (xarajatlar) bitta ro'yxatda.

   Chiqim — Xarajatlar sahifasidagi yozuvlarning o'zi: shu yerda kiritilgan
   chiqim u yerda ham ko'rinadi (va aksincha). Tahrirlash Xarajatlar
   sahifasida qoladi; bu yerda — kiritish va o'chirish. Naqd kirim/chiqim
   kirituvchining smena kassasini o'zgartiradi. */

const fmt = (n: number) => Math.round(Number(n || 0)).toLocaleString()

const TYPE_TONE: Record<RowType, string> = {
  in: "bg-emerald-50 text-emerald-700",
  out: "bg-red-50 text-red-600",
  mark: "bg-amber-50 text-amber-700",
}

const TABLE_OPTIONS = { search: JOURNAL_SEARCH, sort: JOURNAL_SORT }

const filterControlClass =
  "h-9 rounded-md border border-input bg-white px-2.5 text-sm text-gray-700 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"

function Amount({ row }: { row: JournalRow }) {
  return (
    <span
      className={cn(
        "whitespace-nowrap font-semibold tabular-nums",
        row.type === "in" ? "text-emerald-600" : row.type === "out" ? "text-red-600" : "text-amber-700"
      )}
    >
      {row.type === "in" ? "+" : row.type === "out" ? "−" : "="}
      {fmt(row.amount)}
    </span>
  )
}

export function JournalTab({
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
  const { can } = usePermissions()
  const canDelete = can("expense.delete")
  const user = useAuthStore((s) => s.user)

  const incomesQuery = useIncomes(dateFrom, dateTo)
  const expensesQuery = useExpenses(dateFrom, dateTo, true, { keepPrevious: true })
  const incomes = incomesQuery.data
  const expenses = expensesQuery.data
  const loading = incomesQuery.isLoading || expensesQuery.isLoading
  const fetching = incomesQuery.isFetching || expensesQuery.isFetching

  const incomeCategoriesQuery = useExpenseCategories(false, true, "income")
  const expenseCategoriesQuery = useExpenseCategories(false, true)
  const incomeCategories = incomeCategoriesQuery.data?.items ?? []
  const expenseCategories = expenseCategoriesQuery.data?.items ?? []
  const canManageCategories = incomeCategoriesQuery.data?.can_manage ?? canDelete

  const rows = useMemo(() => journalRows(incomes ?? [], groupExpenses(expenses ?? [])), [incomes, expenses])

  const [filters, setFiltersState] = useState<JournalFilters>(EMPTY_JOURNAL_FILTERS)
  const [table, setTable] = useState<TableState>(() => initialTableState("date", "desc"))
  const setFilters = (next: Partial<JournalFilters>) => {
    setFiltersState((f) => ({ ...f, ...next }))
    setTable((t) => ({ ...t, page: 0 }))
  }
  const filtered = useMemo(() => applyJournalFilters(rows, filters), [rows, filters])
  const view = useMemo(() => tableView(filtered, table, TABLE_OPTIONS), [filtered, table])
  // Yig'indi — filtr va qidiruvdan o'tgan BARCHA qatorlar (sahifa emas)
  const matched = useMemo(
    () => tableView(filtered, { ...table, page: 0 }, TABLE_OPTIONS, Number.MAX_SAFE_INTEGER).rows,
    [filtered, table]
  )
  const totals = useMemo(() => journalTotals(matched), [matched])
  const filtering = filters.type !== "all" || !!filters.method || !!table.search.trim()
  const resetFilters = () => {
    setFiltersState(EMPTY_JOURNAL_FILTERS)
    setTable((t) => ({ ...t, search: "", page: 0 }))
  }

  // --- Oynalar ---
  const [incomeOpen, setIncomeOpen] = useState(false)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [categoriesKind, setCategoriesKind] = useState<"income" | "expense" | null>(null)

  const deleteIncome = useDeleteIncome()
  const deleteExpense = useDeleteExpense()
  const remove = async (row: JournalRow) => {
    const question =
      row.type === "out"
        ? tr("\"{{title}}\" chiqimi o'chirilsinmi? U Xarajatlar sahifasidan ham o'chadi.", { title: row.title })
        : row.type === "mark"
          ? tr("Qoldiq belgisi o'chirilsinmi? Pul aylanmasi qoldig'i qayta hisoblanadi.")
          : tr("\"{{title}}\" kirimi o'chirilsinmi?", { title: row.title })
    if (!confirm(question)) return
    try {
      if (row.type === "out") await deleteExpense.mutateAsync({ id: row.id, hotelId: user?.hotel_id })
      else await deleteIncome.mutateAsync(row.id)
    } catch (err) {
      alert(apiErrorMessage(err))
    }
  }

  const [exporting, setExporting] = useState(false)
  const exportExcel = async () => {
    // Server bitta so'rovda 1000 tagacha yozuv beradi — chegaraga yetgan
    // bo'lsa fayl ham chala chiqishini yashirmaymiz
    if (
      ((incomes?.length ?? 0) >= INCOMES_LIMIT || (expenses?.length ?? 0) >= EXPENSES_LIMIT) &&
      !confirm(tr("Bu davrda yozuvlar juda ko'p: ro'yxatda faqat oxirgi {{count}} tasi bor, fayl ham shular bilan chiqadi. To'liq hisobot uchun davrni qisqartiring. Baribir yuklab olinsinmi?", { count: EXPENSES_LIMIT }))
    ) {
      return
    }
    setExporting(true)
    try {
      await downloadXlsx(`${tr("Kirim-chiqim")} ${periodLabel(dateFrom, dateTo)}`, [journalSheet(matched)])
    } catch (err) {
      alert(exportErrorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const categoryChip = (row: JournalRow) =>
    row.category ? (
      <CategoryChip name={row.category} categories={row.type === "in" ? incomeCategories : expenseCategories} />
    ) : (
      <span className="text-gray-300">—</span>
    )

  const typeBadge = (row: JournalRow) => (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", TYPE_TONE[row.type])}>
      {TYPE_LABELS[row.type]}
    </span>
  )

  const deleteButton = (row: JournalRow) =>
    canDelete && (
      <button
        type="button"
        title={tr("O'chirish")}
        aria-label={tr("O'chirish")}
        onClick={() => void remove(row)}
        className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    )

  const head = (column: string, label: string, align?: "left" | "right") => (
    <SortableHead
      column={column}
      active={table.sortBy}
      dir={table.sortDir}
      align={align}
      onSort={(c) => setTable((t) => toggleSort(t, c))}
    >
      {label}
    </SortableHead>
  )

  const emptyText = filtering
    ? tr("Filtrga mos yozuv topilmadi")
    : tr("Tanlangan davrda kirim va chiqim yo'q")

  const cards = [
    { label: tr("Kirim"), value: totals.inflow, sub: tr("{{count}} ta yozuv", { count: totals.inCount }), icon: TrendingUp, tone: "bg-emerald-50 text-emerald-600", text: "text-emerald-700" },
    { label: tr("Chiqim"), value: totals.outflow, sub: tr("{{count}} ta yozuv", { count: totals.outCount }), icon: TrendingDown, tone: "bg-red-50 text-red-600", text: "text-red-600" },
    { label: tr("Farq (kirim − chiqim)"), value: totals.net, sub: filtering ? tr("filtr bo'yicha") : tr("tanlangan davr"), icon: Wallet, tone: "bg-primary-50 text-primary-600", text: totals.net < 0 ? "text-red-600" : "text-gray-900" },
  ]

  return (
    <div className="space-y-4">
      {/* Amallar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500">
          {tr("Bron to'lovlari va do'kon savdosi bu ro'yxatga kirmaydi — ular «Kassa pul aylanmasi»da ko'rinadi.")}
          {fetching && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin text-gray-400" />}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <Button
              variant="outline"
              onClick={exportExcel}
              disabled={exporting || matched.length === 0}
              title={tr("Ro'yxatni (filtr va saralash bilan) Excel fayliga yuklab olish")}
            >
              {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />}
              {tr("Excelga yuklash")}
            </Button>
          )}
          {canManageCategories && (
            <>
              <Button variant="outline" onClick={() => setCategoriesKind("income")}>
                <Tags className="mr-2 h-4 w-4" />
                {tr("Kirim toifalari")}
              </Button>
              <Button variant="outline" onClick={() => setCategoriesKind("expense")}>
                <Tags className="mr-2 h-4 w-4" />
                {tr("Chiqim toifalari")}
              </Button>
            </>
          )}
          <Button variant="outline" className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setExpenseOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            {tr("Chiqim")}
          </Button>
          <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setIncomeOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            {tr("Kirim")}
          </Button>
        </div>
      </div>

      {/* Yig'ma kartalar */}
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="flex items-center gap-3 rounded-xl border bg-white px-4 py-3">
            <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", c.tone)}>
              <c.icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-gray-500">{c.label}</p>
              <p className={cn("truncate text-lg font-bold tabular-nums", c.text)}>
                {tr("{{total}} So'm", { total: fmt(c.value) })}
              </p>
              <p className="text-[11px] text-gray-400">{c.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filtrlar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-gray-200 bg-white p-0.5">
          {(["all", "in", "out"] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setFilters({ type })}
              aria-pressed={filters.type === type}
              className={cn(
                "rounded px-3 py-1.5 text-xs font-medium transition-colors",
                filters.type === type ? "bg-primary-600 text-white" : "text-gray-600 hover:bg-gray-100"
              )}
            >
              {type === "all" ? tr("Hammasi") : TYPE_LABELS[type]}
            </button>
          ))}
        </div>
        <select
          className={cn(filterControlClass, filters.method && "border-primary-300 bg-primary-50/40 text-primary-800")}
          value={filters.method}
          onChange={(e) => setFilters({ method: e.target.value })}
          aria-label={tr("To'lov turi")}
        >
          <option value="">{tr("Barcha to'lov turlari")}</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <TableSearch
          className="min-w-[200px] flex-1 sm:max-w-xs"
          value={table.search}
          onChange={(value) => setTable((t) => setSearch(t, value))}
          placeholder={tr("Nomi, toifa, izoh yoki xodim...")}
        />
        {filtering && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          >
            <FilterX className="h-3.5 w-3.5" />
            {tr("Tozalash")}
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          {/* MOBIL: karta ko'rinishi */}
          <div className="space-y-2.5 md:hidden">
            {view.total === 0 ? (
              <div className="rounded-2xl border border-dashed py-10 text-center text-sm text-gray-400">{emptyText}</div>
            ) : (
              view.rows.map((row) => (
                <div key={row.key} className="rounded-2xl border bg-white p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium leading-tight text-gray-900">{row.title}</p>
                      {row.notes && <p className="mt-0.5 truncate text-xs text-gray-400">{row.notes}</p>}
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        {row.date} · {row.method}
                      </p>
                    </div>
                    <div className="flex flex-shrink-0 flex-col items-end gap-1">
                      <Amount row={row} />
                      {typeBadge(row)}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2 border-t border-gray-100 pt-2.5">
                    {categoryChip(row)}
                    <span className="truncate text-xs text-gray-500">{row.user || tr("Noma'lum")}</span>
                    <span className="ml-auto">{deleteButton(row)}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* PLANSHET/DESKTOP: jadval */}
          <div className="hidden overflow-hidden rounded-xl border bg-white md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  {head("date", tr("Sana"))}
                  <TableHead>{tr("Turi")}</TableHead>
                  {head("title", tr("Nomi"))}
                  {head("category", tr("Toifa"))}
                  {head("method", tr("To'lov turi"))}
                  {head("amount", tr("Summa"), "right")}
                  {head("user", tr("Kim kiritgan"))}
                  {canDelete && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.total === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canDelete ? 8 : 7} className="py-10 text-center text-sm text-gray-400">
                      {emptyText}
                    </TableCell>
                  </TableRow>
                ) : (
                  view.rows.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell className="whitespace-nowrap text-gray-600">{row.date}</TableCell>
                      <TableCell>{typeBadge(row)}</TableCell>
                      <TableCell className="max-w-[260px]">
                        <p className="truncate font-medium text-gray-900">
                          {row.type === "mark" && <Scale className="mr-1 inline h-3.5 w-3.5 text-amber-600" />}
                          {row.title}
                        </p>
                        {row.notes && <p className="truncate text-xs text-gray-400">{row.notes}</p>}
                      </TableCell>
                      <TableCell>{categoryChip(row)}</TableCell>
                      <TableCell className="text-gray-600">{row.method}</TableCell>
                      <TableCell className="text-right">
                        <Amount row={row} />
                      </TableCell>
                      <TableCell className="max-w-[160px] truncate text-gray-600">{row.user || tr("Noma'lum")}</TableCell>
                      {canDelete && <TableCell>{deleteButton(row)}</TableCell>}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            <TablePager
              page={view.page}
              pageCount={view.pageCount}
              label={view.label}
              onPage={(page) => setTable((t) => ({ ...t, page }))}
            />
          </div>
          {/* Mobil sahifalagich */}
          {view.pageCount > 1 && (
            <div className="rounded-xl border bg-white md:hidden">
              <TablePager
                page={view.page}
                pageCount={view.pageCount}
                label={view.label}
                onPage={(page) => setTable((t) => ({ ...t, page }))}
              />
            </div>
          )}
        </>
      )}

      <IncomeFormDialog
        open={incomeOpen}
        onClose={() => setIncomeOpen(false)}
        kind="INCOME"
        categories={incomeCategories}
        canManageCategories={canManageCategories}
        onManageCategories={() => setCategoriesKind("income")}
        todayStr={todayStr}
      />
      <ExpenseFormDialog
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        categories={expenseCategories}
        categoriesReady={!expenseCategoriesQuery.isError}
        categoriesLoading={expenseCategoriesQuery.isLoading}
        canManageCategories={expenseCategoriesQuery.data?.can_manage ?? canDelete}
        onManageCategories={() => setCategoriesKind("expense")}
        todayStr={todayStr}
      />
      <ExpenseCategoriesDialog
        open={categoriesKind !== null}
        onClose={() => setCategoriesKind(null)}
        kind={categoriesKind ?? "income"}
      />
    </div>
  )
}
