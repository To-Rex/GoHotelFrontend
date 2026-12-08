import { useState, useMemo } from "react"
import { format } from "date-fns"
import { TrendingDown, Plus, Trash2, Loader2, User as UserIcon, Tags, X, FilterX, Pencil, FileSpreadsheet } from "lucide-react"
import { EXPENSES_LIMIT, useExpenses, useDeleteExpense } from "../api/expenses"
import { useExpenseCategories } from "../api/expenseCategories"
import type { Expense } from "@/types/api"
import { usePermissions } from "@/lib/permissions"
import { useAuthStore } from "@/store/auth"
import { apiErrorMessage } from "@/lib/apiError"
import { EXPORT_PERMISSIONS, downloadXlsx, exportErrorMessage, periodLabel } from "@/lib/excelExport"
import { Button } from "@/components/ui/button"
import { DateRangePicker } from "@/components/ui/date-range-picker"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { SortableHead, TablePager, TableSearch } from "@/components/ui/table-tools"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import {
  buildDatePresets,
  isRangeInverted,
  resolveDateRange,
} from "@/lib/datePresets"
import { PAYMENT_METHOD_LABELS } from "@/lib/paymentMethods"
import {
  filterRows,
  initialTableState,
  setSearch,
  tableView,
  toggleSort,
  type SortDir,
  type TableState,
} from "@/lib/tableState"
import { tr } from "@/i18n"
import { CategoryChip } from "../components/CategoryChip"
import { ExpenseCategoriesDialog } from "../components/ExpenseCategoriesDialog"
import { ExpenseEditHistoryDialog, ExpenseEditedMark } from "../components/ExpenseEditHistory"
import { ExpenseFormDialog } from "../components/ExpenseFormDialog"
import { ToggleFilter } from "@/features/finance/components/FilterControls"
import { categoryVisual, formatAmountInput } from "../lib/categoryStyle"
import {
  EMPTY_FILTERS,
  METHOD_FILTER_OPTIONS,
  SEARCH_FIELDS,
  SORT_ACCESSORS,
  SORT_OPTIONS,
  activeFilterCount,
  applyExpenseFilters,
  categoryOf,
  editedCount,
  hasCategory,
  toggleCategory,
  userOptions,
  type ExpenseFilters,
} from "../lib/expenseFilters"
import { groupExpenses, partsLabel, type ExpenseGroup } from "../lib/expenseGroups"
import { expenseSheets } from "../lib/expenseExport"

/* Xarajatlar sahifasi.

   Toifalar serverdagi ro'yxatdan (Toifalar oynasi — administrator va
   xarajatni o'chira oladigan xodim boshqaradi). Xarajatda toifa NOM
   bilan saqlanadi, shuning uchun eski, ro'yxatda bo'lmagan nomlar ham
   avvalgidek ko'rinadi va yig'indiga kiradi.

   Qidiruv, filtr (toifa, xodim, to'lov turi, summa oralig'i), saralash
   va sahifalash brauzerda: davr ro'yxati serverdan to'liq keladi.
   Qoidalar `lib/expenseFilters.ts` da, mexanika `lib/tableState.ts`
   (shaxsiy hisobot bilan bir xil). Qisman to'lov bo'laklari bitta
   xarajat bo'lib ko'rinadi (`lib/expenseGroups.ts`).

   Tahrirlash — faqat administrator, super admin va sozlovchi (qalam
   tugmasi; server ham faqat shularga ruxsat beradi). Tahrirlangan
   xarajat nomi yonida sariq belgi — bosilsa kim, qachon, nimadan nimaga
   o'zgartirgani ochiladi; belgi va tarix HAMMAGA ko'rinadi. */

// Nomlar va ro'yxat butun ilova uchun bitta joyda
const METHOD_LABELS = PAYMENT_METHOD_LABELS

const fmt = (n: number) => Number(n || 0).toLocaleString()

const initials = (name?: string | null) => {
  const parts = (name || "").trim().split(/\s+/)
  return (
    `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase() || "?"
  )
}

// Filtr tanlagichlari — qidiruv maydoni bilan bir xil balandlikda
const filterControlClass =
  "h-9 rounded-md border border-input bg-white px-2.5 text-sm text-gray-700 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"

/* Ustun sarlavhasi — komponent BITTA va barqaror (qayta yasalmaydi), aks
   holda React <th> ni qayta o'rnatib fokusni yo'qotardi. */
function SortHead({
  state,
  setState,
  column,
  align,
  className,
  children,
}: {
  state: TableState
  setState: React.Dispatch<React.SetStateAction<TableState>>
  column: string
  align?: "left" | "right"
  className?: string
  children: React.ReactNode
}) {
  return (
    <SortableHead
      column={column}
      active={state.sortBy}
      dir={state.sortDir}
      align={align}
      className={className}
      onSort={(c) => setState((t) => toggleSort(t, c))}
    >
      {children}
    </SortableHead>
  )
}

export const ExpensesPage = () => {
  const { can, isAdmin } = usePermissions()
  // Xarajat kiritish barcha rollar uchun ochiq (backend ham shunday);
  // o'chirish esa expense.delete ruxsati bilan (admin avtomatik)
  const canCreate = true
  const canDelete = can("expense.delete")
  // Tahrirlash — FAQAT administrator, super admin va sozlovchi (ruxsat
  // belgisi bilan berilmaydi; server ham shunday tekshiradi)
  const canEdit = isAdmin
  const showActions = canEdit || canDelete
  // Excelga eksport — administrator, menejer va hisobchi (server ham shunday)
  const canExport = can(...EXPORT_PERMISSIONS)
  const user = useAuthStore((s) => s.user)

  const todayStr = format(new Date(), "yyyy-MM-dd")

  /* Toifalar ro'yxati — chiplar, filtr va yangi xarajat oynasi uchun.
     Eski server (toifalar yo'q) xato qaytaradi — oyna oddiy matn
     maydoniga tushadi, sahifa qolgan qismi avvalgidek ishlaydi. */
  const categoriesQuery = useExpenseCategories(false, true)
  const categories = categoriesQuery.data?.items ?? []
  const categoriesReady = !categoriesQuery.isError
  // Serverning javobi aniq; kelmagan bo'lsa o'chirish ruxsati bilan bir xil
  const canManageCategories = categoriesQuery.data?.can_manage ?? canDelete

  /* Davr tanlash. Qaysi tugma bosilgani KALIT sifatida saqlanadi, sanalarga
     qarab topilmaydi: ikki davr bir xil oraliqqa tushishi mumkin (oyning
     1-kunida "Shu oy" = "Bugun", 7-kunida "Shu oy" = "Oxirgi 7 kun") va
     o'shanda tanlov noto'g'ri tugmada qolib ketardi. Batafsil izoh
     `lib/datePresets.ts` da. */
  const [presetKey, setPresetKey] = useState<string | null>("today")
  const [custom, setCustom] = useState({ from: todayStr, to: todayStr })

  // Kun almashsa tugmalar sanasi ham yangilanadi — sahifa yarim tundan
  // o'tib ketsa "Bugun" kechagi kunda qolib ketmasin.
  const presets = useMemo(() => buildDatePresets(new Date(todayStr)), [todayStr])
  const { from: dateFrom, to: dateTo } = resolveDateRange(
    presets,
    presetKey,
    custom
  )
  const rangeInverted = isRangeInverted(dateFrom, dateTo)

  const selectPreset = (p: { key: string; from: string; to: string }) => {
    setPresetKey(p.key)
    // Qo'lda tahrirlashga o'tilganda shu sanalardan davom etsin
    setCustom({ from: p.from, to: p.to })
  }

  const editRange = (next: { from: string; to: string }) => {
    setCustom(next)
    setPresetKey(null)
  }

  const {
    data: expenses = [],
    isLoading,
    isFetching,
  } = useExpenses(dateFrom, dateTo, true, { keepPrevious: true })
  const deleteMutation = useDeleteExpense()

  // Eski backendda date_from/date_to bo'lmasa ham to'g'ri ishlashi uchun
  // mijoz tomonida ham filtrlaymiz
  const inRange = useMemo(
    () =>
      expenses.filter((e) => {
        const d = String(e.expense_date || "").slice(0, 10)
        if (dateFrom && d < dateFrom) return false
        if (dateTo && d > dateTo) return false
        return true
      }),
    [expenses, dateFrom, dateTo]
  )

  // Qisman to'lov bo'laklari (bir `split_group`) — ro'yxatda BITTA xarajat
  const groups = useMemo(() => groupExpenses(inRange), [inRange])

  /* Filtrlar va jadval holati (qidiruv, saralash, sahifa). Davr almashsa
     ham turadi — xodim "Aziz kiritgan naqd xarajatlar"ni bir necha davrda
     ko'rib chiqishi mumkin. Filtr o'zgarsa sahifa boshiga qaytadi. */
  const [filters, setFiltersState] = useState<ExpenseFilters>(EMPTY_FILTERS)
  const [table, setTable] = useState<TableState>(() => initialTableState("expense_date", "desc"))
  const setFilters = (update: (f: ExpenseFilters) => ExpenseFilters) => {
    setFiltersState(update)
    setTable((t) => ({ ...t, page: 0 }))
  }
  const resetFilters = () => {
    setFiltersState(EMPTY_FILTERS)
    setTable((t) => ({ ...t, search: "", page: 0 }))
  }

  const filteredGroups = useMemo(() => applyExpenseFilters(groups, filters), [groups, filters])
  // Qidiruvdan ham o'tganlari (sahifalashdan oldin) — yig'indi uchun
  const matched = useMemo(
    () => filterRows(filteredGroups, table.search, SEARCH_FIELDS),
    [filteredGroups, table.search]
  )
  const view = useMemo(
    () => tableView(filteredGroups, table, { search: SEARCH_FIELDS, sort: SORT_ACCESSORS }),
    [filteredGroups, table]
  )
  const filterCount = activeFilterCount(filters) + (table.search.trim() ? 1 : 0)
  const filtering = filterCount > 0
  const users = useMemo(() => userOptions(groups), [groups])
  const editedTotal = useMemo(() => editedCount(groups), [groups])

  const total = inRange.reduce((s, e) => s + Number(e.amount || 0), 0)
  const matchedTotal = matched.reduce((s, g) => s + g.amount, 0)

  // Kategoriyalar bo'yicha taqsimot — davrdagi hamma xarajat (filtrsiz),
  // aks holda filtr bosilgach qolgan chiplar yo'qolib qolardi
  const byCategory = useMemo(() => {
    const m: Record<string, number> = {}
    for (const e of inRange) {
      const key = categoryOf(e)
      m[key] = (m[key] || 0) + Number(e.amount || 0)
    }
    return Object.entries(m).sort(([, a], [, b]) => b - a)
  }, [inRange])

  const toggleUser = (id: string) =>
    setFilters((f) => ({ ...f, user: f.user === id ? null : id }))

  // --- Oynalar: yangi xarajat, tahrirlash, tahrir tarixi va toifalar ---
  const [modalOpen, setModalOpen] = useState(false)
  // Tahrirlanayotgan xarajat KALITI: ro'yxat yangilansa ham oyna eng
  // so'nggi qiymatlarni oladi (guruh obyekti har yangilanishda almashadi)
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [historyKey, setHistoryKey] = useState<string | null>(null)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const editing = useMemo(
    () => (editingKey ? groups.find((g) => g.key === editingKey) ?? null : null),
    [groups, editingKey]
  )
  const historyGroup = useMemo(
    () => (historyKey ? groups.find((g) => g.key === historyKey) ?? null : null),
    [groups, historyKey]
  )
  const closeForm = () => {
    setModalOpen(false)
    setEditingKey(null)
  }

  /* Excelga eksport: ekrandagi ro'yxatning HAMMASI — filtr, qidiruv va
     saralash bilan, faqat ko'rinib turgan sahifasi emas. */
  const [exporting, setExporting] = useState(false)
  const exportExcel = async () => {
    // Server bitta so'rovda 1000 tagacha yozuv beradi — ro'yxat shu
    // chegaraga yetgan bo'lsa, fayl ham chala chiqishini yashirmaymiz
    if (
      expenses.length >= EXPENSES_LIMIT &&
      !confirm(tr("Bu davrda xarajatlar juda ko'p: ro'yxatda faqat oxirgi {{count}} ta yozuv bor, fayl ham shular bilan chiqadi. To'liq hisobot uchun davrni qisqartiring. Baribir yuklab olinsinmi?", { count: EXPENSES_LIMIT }))
    ) {
      return
    }
    const rows = tableView(
      filteredGroups,
      { ...table, page: 0 },
      { search: SEARCH_FIELDS, sort: SORT_ACCESSORS },
      Number.MAX_SAFE_INTEGER
    ).rows
    setExporting(true)
    try {
      await downloadXlsx(`${tr("Xarajatlar")} ${periodLabel(dateFrom, dateTo)}`, expenseSheets(rows))
    } catch (err) {
      alert(exportErrorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const onDelete = async (g: ExpenseGroup<Expense>) => {
    const e = g.main
    const question = g.isSplit
      ? tr("\"{{title}}\" xarajatini o'chirasizmi? Uning {{count}} ta to'lov bo'lagi birga o'chadi.", {
          title: e.title,
          count: g.parts.length,
        })
      : tr("\"{{title}}\" xarajatini o'chirasizmi?", { title: e.title })
    if (!confirm(question)) return
    try {
      // Bo'lak o'chirilsa server butun xarajatni (barcha bo'laklarini) o'chiradi
      await deleteMutation.mutateAsync({ id: e.id, hotelId: user?.hotel_id })
    } catch (err) {
      alert(apiErrorMessage(err))
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">{tr("Xarajatlar")}</h1>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  }

  const emptyText = filtering
    ? tr("Filtr bo'yicha xarajat topilmadi")
    : tr("Tanlangan davrda xarajatlar yo'q")

  /* Kiritgan xodim — bosilsa faqat shu xodimning xarajatlari qoladi */
  const userButton = (e: Expense, compact = false) => {
    const active = filters.user === e.created_by
    return (
      <button
        type="button"
        onClick={() => toggleUser(e.created_by)}
        aria-pressed={active}
        title={active ? tr("Filtrni olib tashlash") : tr("Faqat shu xodim kiritganlari")}
        className={cn(
          "flex min-w-0 items-center gap-2 rounded-md text-left transition-colors hover:bg-gray-100",
          compact ? "-ml-1 px-1 py-0.5" : "-mx-1.5 -my-1 px-1.5 py-1",
          active && "bg-primary-50 ring-1 ring-primary-200"
        )}
      >
        <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-primary-600 text-[10px] font-semibold text-white">
          {e.created_by_name ? initials(e.created_by_name) : <UserIcon className="h-3.5 w-3.5" />}
        </span>
        <span className={cn("truncate", compact ? "text-sm text-gray-700" : "text-gray-700")}>
          {e.created_by_name || tr("Noma'lum")}
        </span>
      </button>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tr("Xarajatlar")}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {tr("{{v}} · {{count}} ta chiqim", { v: dateFrom || dateTo
              ? tr("Davr: {{v}} — {{v2}}", { v: dateFrom || "...", v2: dateTo || "..." })
              : tr("Davr: barcha davr"), count: groups.length })}
            {/* Davr almashganda eski ro'yxat joyida qoladi, shuning uchun
                yangilanayotganini shu kichik belgi bildiradi. */}
            {isFetching && (
              <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin text-gray-400" />
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <Button
              variant="outline"
              onClick={exportExcel}
              disabled={exporting || matched.length === 0}
              title={tr("Ro'yxatni (filtr va saralash bilan) Excel fayliga yuklab olish")}
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 mr-2" />
              )}
              {tr("Excelga yuklash")}
            </Button>
          )}
          {categoriesReady && canManageCategories && (
            <Button variant="outline" onClick={() => setCategoriesOpen(true)}>
              <Tags className="h-4 w-4 mr-2" />
              {tr("Toifalar")}
            </Button>
          )}
          {canCreate && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              {tr("Xarajat qo'shish")}
            </Button>
          )}
        </div>
      </div>

      {/* Davr tanlash */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => selectPreset(p)}
              aria-pressed={presetKey === p.key}
              className={cn(
                "px-3 py-1.5 rounded-md text-xs font-medium border transition-colors",
                presetKey === p.key
                  ? "border-primary-600 bg-primary-50 text-primary-700"
                  : "border-gray-200 text-gray-600 hover:bg-gray-50"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        {/* Bitta kalendar — moliya sahifasidagi bilan bir xil: oraliq ikki
            bosishda, tez tugmalar ichida, aniq sana qo'lda pastdagi maydonlarda */}
        <DateRangePicker
          value={{ from: dateFrom, to: dateTo }}
          onChange={editRange}
          presets={presets}
          presetKey={presetKey}
          onPreset={selectPreset}
        />
      </div>

      {/* Teskari oraliqda ro'yxat doim bo'sh chiqadi. Buni aytmasak,
          "xarajatlar yo'q" degan yozuv sanalar almashib qolganini emas,
          xarajat yozilmaganini bildirayotgandek tuyuladi. */}
      {rangeInverted && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          {tr("Boshlanish sanasi tugash sanasidan keyin turibdi — shuning uchun ro'yxat bo'sh. Sanalarni almashtirib ko'ring.")}
        </p>
      )}

      {/* Jami + kategoriyalar taqsimoti (chip bosilsa — toifa filtri) */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="rounded-lg border bg-white px-4 py-3 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
            <TrendingDown className="h-4.5 w-4.5" size={18} />
          </span>
          <div>
            <p className="text-xs text-gray-500">{tr("Jami xarajat")}</p>
            <p className="text-lg font-bold text-gray-900">{tr("{{total}} So'm", { total: fmt(total) })}</p>
          </div>
        </div>
        {byCategory.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {byCategory.map(([cat, sum]) => {
              const { Icon, color } = categoryVisual(cat, categories)
              const active = hasCategory(filters, cat)
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilters((f) => toggleCategory(f, cat))}
                  aria-pressed={active}
                  title={active ? tr("Filtrni olib tashlash") : tr("Faqat shu toifani ko'rsatish")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-[box-shadow,opacity]",
                    color.chip,
                    active ? "ring-2 ring-gray-900/30 ring-offset-1" : "hover:opacity-85",
                    filters.categories.length > 0 && !active && "opacity-55"
                  )}
                >
                  <Icon className="h-3 w-3 flex-shrink-0" aria-hidden />
                  <span className="font-medium">{tr(cat)}</span>
                  <span className="font-semibold tabular-nums">{fmt(sum)}</span>
                </button>
              )
            })}
            {filters.categories.length > 0 && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, categories: [] }))}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              >
                <X className="h-3 w-3" />
                {tr("Hammasi")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Qidiruv, filtrlar va (mobilda) saralash */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <TableSearch
            className="w-full sm:w-64"
            value={table.search}
            onChange={(v) => setTable((t) => setSearch(t, v))}
            placeholder={tr("Nomi, izohi, toifa, xodim yoki summa...")}
          />
          <select
            className={cn(filterControlClass, "min-w-[150px] flex-1 sm:flex-none")}
            value={filters.user ?? ""}
            onChange={(e) => setFilters((f) => ({ ...f, user: e.target.value || null }))}
            aria-label={tr("Kim kiritgan")}
          >
            <option value="">{tr("Barcha xodimlar")}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.count})
              </option>
            ))}
          </select>
          <select
            className={cn(filterControlClass, "min-w-[150px] flex-1 sm:flex-none")}
            value={filters.method ?? ""}
            onChange={(e) => setFilters((f) => ({ ...f, method: e.target.value || null }))}
            aria-label={tr("To'lov turi")}
          >
            <option value="">{tr("Barcha to'lov turlari")}</option>
            {METHOD_FILTER_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            <input
              type="text"
              inputMode="numeric"
              className={cn(filterControlClass, "w-[110px] tabular-nums")}
              placeholder={tr("Summa dan")}
              aria-label={tr("Summa dan")}
              value={filters.minAmount}
              onChange={(e) => setFilters((f) => ({ ...f, minAmount: formatAmountInput(e.target.value) }))}
            />
            <span className="text-xs text-gray-400">—</span>
            <input
              type="text"
              inputMode="numeric"
              className={cn(filterControlClass, "w-[110px] tabular-nums")}
              placeholder={tr("gacha")}
              aria-label={tr("Summa gacha")}
              value={filters.maxAmount}
              onChange={(e) => setFilters((f) => ({ ...f, maxAmount: formatAmountInput(e.target.value) }))}
            />
          </div>
          {/* Faqat tahrirlanganlar — davrda tahrirlangan xarajat bo'lsa yoki filtr yoqilgan bo'lsa */}
          {(editedTotal > 0 || filters.edited) && (
            <ToggleFilter
              checked={filters.edited}
              onChange={(edited) => setFilters((f) => ({ ...f, edited }))}
            >
              {tr("Tahrirlanganlar ({{count}})", { count: editedTotal })}
            </ToggleFilter>
          )}
          {/* Mobilda jadval sarlavhasi yo'q — saralash shu tanlagichda */}
          <select
            className={cn(filterControlClass, "flex-1 md:hidden")}
            value={`${table.sortBy}:${table.sortDir}`}
            onChange={(e) => {
              const [sortBy, sortDir] = e.target.value.split(":")
              setTable((t) => ({ ...t, sortBy, sortDir: sortDir as SortDir, page: 0 }))
            }}
            aria-label={tr("Saralash")}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {filtering && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            >
              <FilterX className="h-3.5 w-3.5" />
              {tr("Tozalash ({{count}})", { count: filterCount })}
            </button>
          )}
        </div>
        {filtering && (
          <p className="text-xs text-gray-500">
            {tr("Topildi: {{count}} ta xarajat, {{total}} So'm", {
              count: view.total,
              total: fmt(matchedTotal),
            })}
          </p>
        )}
      </div>

      {/* MOBIL: xarajatlar karta ko'rinishida (jadval planshet/desktopda) */}
      <div className="space-y-2.5 md:hidden">
        {view.total === 0 ? (
          <div className="rounded-2xl border border-dashed py-10 text-center text-sm text-gray-400">
            {emptyText}
          </div>
        ) : (
          <>
            {view.rows.map((g) => {
              const e = g.main
              return (
                <div key={g.key} className="rounded-2xl border bg-white p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 leading-tight">{e.title}</p>
                      <ExpenseEditedMark
                        expense={e}
                        onOpen={() => setHistoryKey(g.key)}
                        className="mt-1"
                      />
                      {e.notes && (
                        <p className="mt-0.5 truncate text-xs leading-tight text-gray-400">
                          {e.notes}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] leading-tight text-gray-400">
                        {e.expense_date} · {g.isSplit ? partsLabel(g) : METHOD_LABELS[e.payment_method] || e.payment_method}
                      </p>
                    </div>
                    <div className="flex flex-shrink-0 flex-col items-end gap-1">
                      <span className="font-semibold text-red-600">
                        −{fmt(g.amount)}{" "}
                        <span className="text-xs font-normal text-gray-400">{tr("So'm")}</span>
                      </span>
                      {e.category ? (
                        <CategoryChip
                          name={e.category}
                          categories={categories}
                          active={hasCategory(filters, e.category)}
                          onClick={() => setFilters((f) => toggleCategory(f, categoryOf(e)))}
                          title={tr("Faqat shu toifani ko'rsatish")}
                        />
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 border-t border-gray-100 pt-2.5">
                    {userButton(e, true)}
                    {showActions && (
                      <div className="ml-auto flex flex-shrink-0 items-center gap-0.5">
                        {canEdit && (
                          <button
                            type="button"
                            title={tr("Tahrirlash")}
                            aria-label={tr("Tahrirlash")}
                            onClick={() => setEditingKey(g.key)}
                            className="p-1.5 rounded-md text-gray-400 hover:bg-primary-50 hover:text-primary-700"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            title={tr("O'chirish")}
                            aria-label={tr("O'chirish")}
                            onClick={() => onDelete(g)}
                            className="p-1.5 rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
            <div className="rounded-2xl border bg-white">
              <TablePager
                page={view.page}
                pageCount={view.pageCount}
                label={view.label}
                onPage={(page) => setTable((t) => ({ ...t, page }))}
              />
            </div>
          </>
        )}
      </div>

      {/* DESKTOP/PLANSHET: jadval ko'rinishi, sarlavha bosilsa saralanadi */}
      <div className="hidden rounded-lg border bg-white overflow-hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50/80">
              <SortHead state={table} setState={setTable} column="expense_date">{tr("Sana")}</SortHead>
              <SortHead state={table} setState={setTable} column="title">{tr("Xarajat")}</SortHead>
              <SortHead state={table} setState={setTable} column="category">{tr("Kategoriya")}</SortHead>
              <SortHead state={table} setState={setTable} column="payment_method">{tr("To'lov turi")}</SortHead>
              <SortHead state={table} setState={setTable} column="created_by_name">{tr("Kim kiritgan")}</SortHead>
              <SortHead state={table} setState={setTable} column="amount" align="right">{tr("Summa")}</SortHead>
              {showActions && <TableHead className="text-right">{tr("Amallar")}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.total === 0 ? (
              <TableRow>
                <TableCell colSpan={showActions ? 7 : 6} className="py-12">
                  <div className="flex flex-col items-center gap-2 text-gray-400">
                    <TrendingDown className="h-8 w-8" />
                    <p className="text-sm">{emptyText}</p>
                    {filtering && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="text-xs font-medium text-primary-600 hover:text-primary-700"
                      >
                        {tr("Filtrlarni tozalash")}
                      </button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              view.rows.map((g) => {
                const e = g.main
                return (
                  <TableRow key={g.key}>
                    <TableCell className="text-gray-600">{e.expense_date}</TableCell>
                    <TableCell>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                        <p className="font-medium text-gray-900 leading-tight">{e.title}</p>
                        <ExpenseEditedMark expense={e} onOpen={() => setHistoryKey(g.key)} />
                      </div>
                      {e.notes && (
                        <p className="text-xs text-gray-400 leading-tight mt-0.5 max-w-[280px] truncate">
                          {e.notes}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      {e.category ? (
                        <CategoryChip
                          name={e.category}
                          categories={categories}
                          active={hasCategory(filters, e.category)}
                          onClick={() => setFilters((f) => toggleCategory(f, categoryOf(e)))}
                          title={tr("Faqat shu toifani ko'rsatish")}
                        />
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-gray-600">
                      {g.isSplit ? (
                        // Qisman to'lov: har bo'lak o'z qatorida, katta summadan kichikka
                        <div className="flex flex-col gap-0.5">
                          {g.parts.map((p) => (
                            <span key={p.id} className="text-xs whitespace-nowrap">
                              <span className="text-gray-500">{METHOD_LABELS[p.payment_method] || p.payment_method}</span>{" "}
                              <span className="font-medium tabular-nums text-gray-800">{fmt(p.amount)}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        METHOD_LABELS[e.payment_method] || e.payment_method
                      )}
                    </TableCell>
                    <TableCell>{userButton(e)}</TableCell>
                    <TableCell className="text-right font-semibold text-red-600">
                      −{fmt(g.amount)}{" "}
                      <span className="text-xs font-normal text-gray-400">{tr("So'm")}</span>
                    </TableCell>
                    {showActions && (
                      <TableCell className="text-right whitespace-nowrap">
                        {canEdit && (
                          <button
                            type="button"
                            title={tr("Tahrirlash")}
                            aria-label={tr("Tahrirlash")}
                            onClick={() => setEditingKey(g.key)}
                            className="p-1.5 rounded-md text-gray-400 hover:bg-primary-50 hover:text-primary-700"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            title={tr("O'chirish")}
                            aria-label={tr("O'chirish")}
                            onClick={() => onDelete(g)}
                            className="p-1.5 rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
        {view.total > 0 && (
          <TablePager
            page={view.page}
            pageCount={view.pageCount}
            label={view.label}
            onPage={(page) => setTable((t) => ({ ...t, page }))}
          />
        )}
      </div>

      <ExpenseFormDialog
        open={modalOpen || editing !== null}
        onClose={closeForm}
        expense={editing}
        categories={categories}
        categoriesReady={categoriesReady}
        categoriesLoading={categoriesQuery.isLoading}
        canManageCategories={canManageCategories}
        onManageCategories={() => setCategoriesOpen(true)}
        todayStr={todayStr}
      />
      <ExpenseEditHistoryDialog group={historyGroup} onClose={() => setHistoryKey(null)} />
      <ExpenseCategoriesDialog open={categoriesOpen} onClose={() => setCategoriesOpen(false)} />
    </div>
  )
}
