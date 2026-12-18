import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { format } from "date-fns"
import {
  Wallet,
  ReceiptText,
  CircleDollarSign,
  AlertCircle,
  LayoutDashboard,
  TrendingDown,
  TrendingUp,
  Store,
  BedDouble,
  Banknote,
  Undo2,
  Gavel,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  FileSpreadsheet,
  Loader2,
  ArrowLeftRight,
  ChevronRight,
} from "lucide-react"
import { useFinanceSummary } from "../api/finance"
import { DateRangePicker } from "@/components/ui/date-range-picker"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { buildDatePresets, resolveDateRange } from "@/lib/datePresets"
import { DebtorsPanel } from "../components/DebtorsPanel"
import { InvoicesSection } from "../components/InvoicesSection"
import { PaymentsSection } from "../components/PaymentsSection"
import { ShopSection } from "../components/ShopSection"
import { ShopProfitPanel } from "../components/ShopProfitPanel"
import { PenaltiesSection } from "../components/PenaltiesSection"
import { CashNowCard } from "@/features/shifts/components/CashNowCard"
import { PAYMENT_METHOD_LABELS } from "@/lib/paymentMethods"
import type { SortDir } from "@/lib/tableState"
import { sortMethodRows } from "../lib/financeFilters"
import { tr } from "@/i18n"
import { api } from "@/lib/api"
import { EXPORT_PERMISSIONS, downloadXlsx, exportErrorMessage, fetchAllRows, periodLabel } from "@/lib/excelExport"
import { usePermissions } from "@/lib/permissions"
import { Button } from "@/components/ui/button"
import type { PenaltyJournal } from "@/features/reservations/api/penalties"
import type { StaffReport } from "../api/financeStats"
import type { Expense, Invoice, PaymentRecord } from "@/types/api"
import { financeSheets } from "../lib/financeExport"

/**
 * Moliya sahifasi.
 *
 * Sahifa BO'LIMLARGA ajratilgan. Ilgari beshta to'liq jadval bir vaqtda,
 * bitta uzun sahifada chizilardi: yozuvlar ko'payganda brauzer minglab
 * qatorni ushlab turardi va kerakli narsani topish uchun sahifani
 * oxirigacha aylantirish kerak edi. Endi faqat ochilgan bo'lim yuklanadi
 * va chiziladi.
 *
 * Bo'lim menyusi `/settings` dagidek: keng ekranda chapda yopishib
 * turadigan ustun, tor ekranda tepada aylanadigan qator. Yon ustun
 * gorizontal qatordan afzal — ro'yxat doim ko'z oldida qoladi va har
 * bo'lim yoniga yozuvlar soni sig'adi.
 *
 * Sozlamalardan bitta farqi bor: u yerda bo'limlar bitta sahifada turadi
 * va menyu faqat kerakli joyga siljitadi. Bu yerda unday qilib bo'lmaydi
 * — sahifaning og'irligi aynan hammasini bir vaqtda chizishdan edi.
 *
 * Yig'ma raqamlar (kartalar, sof natija, to'lov usullari, xarajat
 * toifalari) `/finance/summary` dan keladi. Ular jadvallarga BOG'LIQ
 * EMAS: jadval bir sahifa ko'rsatsa ham summalar butun davr bo'yicha
 * to'liq qoladi. Ilgari ular brauzerda, yuklab olingan ro'yxatlar
 * ustidan hisoblanardi va ro'yxat chegaraga (500 qator) yetganda
 * jimgina kam chiqardi.
 */

const fmt = (n: number) => Number(n || 0).toLocaleString()

const SECTIONS = [
  {
    key: "overview",
    label: tr("Umumiy"),
    desc: tr("Davr yakuni, qarzdorlar va pul harakati usullar bo'yicha"),
    icon: LayoutDashboard,
    iconClass: "bg-primary-50 text-primary-600",
  },
  {
    key: "payments",
    label: tr("To'lovlar"),
    desc: tr("Statistika va davrda qabul qilingan to'lovlar — qidirish, filtrlash va saralash mumkin"),
    icon: Wallet,
    iconClass: "bg-emerald-50 text-emerald-600",
  },
  {
    key: "shop",
    label: tr("Do'kon"),
    desc: tr("Foyda va zarar, bronga yozilgan qarzlar va davrda to'langan savdolar"),
    icon: Store,
    iconClass: "bg-violet-50 text-violet-600",
  },
  {
    key: "invoices",
    label: tr("Hisob-fakturalar"),
    desc: tr("Statistika, hujjatlar, to'langan summa va qolgan qarz"),
    icon: ReceiptText,
    iconClass: "bg-blue-50 text-blue-600",
  },
  {
    key: "penalties",
    label: tr("Jarimalar"),
    desc: tr("Kech chiqish va buzilgan narsalar uchun yozilgan jarimalar"),
    icon: Gavel,
    iconClass: "bg-rose-50 text-rose-600",
  },
] as const

type SectionKey = (typeof SECTIONS)[number]["key"]

/** "To'lov usullari bo'yicha" jadvali sarlavhasi — bosilsa saralanadi.
 *  Uchinchi bosishda tanish tartibga (naqd, karta, ...) qaytadi. */
function MethodHead({
  column,
  sort,
  onSort,
  align = "right",
  children,
}: {
  column: string
  sort: { by: string; dir: SortDir }
  onSort: (column: string) => void
  align?: "left" | "right"
  children: React.ReactNode
}) {
  const active = sort.by === column
  const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown
  return (
    <th className={cn("px-4 py-2", align === "right" && "text-right")}>
      <button
        type="button"
        onClick={() => onSort(column)}
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
        className={cn(
          "inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider transition-colors hover:text-primary-700",
          active ? "text-primary-700" : "text-gray-400"
        )}
      >
        {children}
        <Icon className={cn("h-3 w-3", active ? "opacity-100" : "opacity-40")} />
      </button>
    </th>
  )
}

/**
 * Bo'lim menyusi: keng ekranda chapda ustun, tor ekranda tepada qator.
 *
 * Yonidagi son — o'sha bo'limda nechta yozuv borligi. Xodim bo'limni
 * ochmasdan turib unda ish bor-yo'qligini ko'radi. Tor ekranda son
 * berkitiladi: u yerda qator siqilib qolardi.
 */
function FinanceNav({
  active,
  onSelect,
  counts,
}: {
  active: SectionKey
  onSelect: (key: SectionKey) => void
  counts: Partial<Record<SectionKey, number>>
}) {
  return (
    <nav className="flex gap-1.5 overflow-x-auto pb-1 lg:sticky lg:top-4 lg:w-60 lg:flex-shrink-0 lg:flex-col lg:overflow-visible lg:pb-0">
      {SECTIONS.map((s) => {
        const isActive = active === s.key
        const count = counts[s.key]
        return (
          <button
            key={s.key}
            type="button"
            onClick={() => onSelect(s.key)}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex flex-shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors lg:w-full",
              isActive
                ? "border-primary-300 bg-primary-50/60 text-primary-800"
                : "border-transparent text-gray-600 hover:bg-gray-100"
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg",
                s.iconClass
              )}
            >
              <s.icon className="h-4 w-4" />
            </span>
            <span className="whitespace-nowrap text-sm font-medium lg:whitespace-normal">
              {s.label}
            </span>
            {count !== undefined && (
              <span
                className={cn(
                  "ml-auto hidden flex-shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums lg:inline",
                  isActive
                    ? "bg-primary-100 text-primary-700"
                    : "bg-gray-100 text-gray-500"
                )}
              >
                {count}
              </span>
            )}
          </button>
        )
      })}
      {/* Alohida sahifa: kirim-chiqim jurnali va kassa pul aylanmasi */}
      <Link
        to="/cashbook"
        className="flex flex-shrink-0 items-center gap-2.5 rounded-xl border border-transparent px-3 py-2.5 text-left text-gray-600 transition-colors hover:bg-gray-100 lg:w-full"
      >
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
          <ArrowLeftRight className="h-4 w-4" />
        </span>
        <span className="whitespace-nowrap text-sm font-medium lg:whitespace-normal">{tr("Kirim-chiqim")}</span>
        <ChevronRight className="ml-auto hidden h-4 w-4 flex-shrink-0 text-gray-400 lg:block" />
      </Link>
    </nav>
  )
}

export const FinancePage = () => {
  const todayStr = format(new Date(), "yyyy-MM-dd")

  // Standart holat — bugungi hisobot
  /* Tanlangan davr kalit sifatida saqlanadi, sanalarga qarab topilmaydi:
     "Shu oy" oyning 1-kunida "Bugun" bilan, 7-kunida "Oxirgi 7 kun" bilan
     bir xil oraliq beradi va o'shanda tanlov noto'g'ri tugmada qolardi.
     Izoh `lib/datePresets.ts` da. */
  const [presetKey, setPresetKey] = useState<string | null>("today")
  const [custom, setCustom] = useState({ from: todayStr, to: todayStr })
  const [statusFilter, setStatusFilter] = useState("")
  const [section, setSection] = useState<SectionKey>("overview")
  // Usullar jadvali tartibi: bo'sh — tanish tartib (naqd, karta, online, ...)
  const [methodSort, setMethodSort] = useState<{ by: string; dir: SortDir }>({ by: "", dir: "desc" })
  const sortMethods = (column: string) =>
    setMethodSort((s) => {
      if (s.by !== column) return { by: column, dir: column === "label" ? "asc" : "desc" }
      const first: SortDir = column === "label" ? "asc" : "desc"
      // Ikkinchi bosish — teskari, uchinchisi — tanish tartib
      return s.dir === first ? { by: column, dir: first === "asc" ? "desc" : "asc" } : { by: "", dir: "desc" }
    })

  // Tez tanlovlar: bugungi/kechagi kun, 7 kun, shu oy, barcha davr.
  // Kun almashsa sanalar ham yangilanadi.
  const presets = useMemo(
    () => buildDatePresets(new Date(todayStr), { withYesterday: true }),
    [todayStr]
  )
  const { from: dateFrom, to: dateTo } = resolveDateRange(
    presets,
    presetKey,
    custom
  )

  const selectPreset = (p: { key: string; from: string; to: string }) => {
    setPresetKey(p.key)
    setCustom({ from: p.from, to: p.to })
  }

  const editRange = (next: { from: string; to: string }) => {
    setCustom(next)
    setPresetKey(null)
  }

  const {
    data: summary,
    isLoading,
    isError,
  } = useFinanceSummary(dateFrom, dateTo, statusFilter || undefined)

  // Xarajatlar hisobotga qo'shiladi (sof natija uchun) — endpoint barcha
  // tizimga kirgan foydalanuvchilar uchun ochiq
  const canExpenses = true

  /* To'lov turlari bo'yicha to'liq tafsilot.

     Uch manba bir jadvalda: bron to'lovlari, do'kon savdosi va xarajatlar.
     Yig'indilar serverdan keladi; bu yerda faqat tartib va sof qiymat
     hisoblanadi.

     Tanish usullar avval, tartibda; notanishlari oxirida — ular ham
     ko'rinishi kerak, aks holda pul jimgina yo'qolganday tuyuladi. */
  const methodRows = useMemo(() => {
    const rows = summary?.methods ?? []
    const known = Object.keys(PAYMENT_METHOD_LABELS)
    const rank = (key: string) => {
      const index = known.indexOf(key)
      return index === -1 ? known.length : index
    }
    return [...rows]
      .sort((a, b) => rank(a.key) - rank(b.key))
      .map((row) => {
        const income = row.pay + row.shop
        return {
          ...row,
          label: PAYMENT_METHOD_LABELS[row.key] || row.key,
          income,
          net: income - row.expense,
        }
      })
  }, [summary])

  /* Jadvalning "Jami" qatori — qatorlarning o'zidan. Alohida hisoblansa
     yaxlitlash yoki bo'lib to'lash farqi jadval ichida qarama-qarshilik
     bo'lib ko'rinardi */
  const methodTotals = useMemo(
    () =>
      methodRows.reduce(
        (acc, r) => ({
          pay: acc.pay + r.pay,
          shop: acc.shop + r.shop,
          income: acc.income + r.income,
          expense: acc.expense + r.expense,
          net: acc.net + r.net,
        }),
        { pay: 0, shop: 0, income: 0, expense: 0, net: 0 }
      ),
    [methodRows]
  )

  // Kassadagi naqd: tushum (to'lovlar + do'kon), xarajat va qoldiq. Kartada
  // qoldiq bilan birga xarajat ayirilmagan tushum ham ko'rinadi — kassir
  // kun davomida qancha naqd qabul qilgani alohida savol
  const sortedMethodRows = useMemo(
    () => sortMethodRows(methodRows, methodSort.by, methodSort.dir),
    [methodRows, methodSort]
  )

  const cash = useMemo(() => {
    const row = methodRows.find((r) => r.key === "CASH")
    return { income: row?.income ?? 0, expense: row?.expense ?? 0, net: row?.net ?? 0 }
  }, [methodRows])
  const cashOnHand = cash.net

  const activeSection = SECTIONS.find((s) => s.key === section) ?? SECTIONS[0]

  /* Excel hisobot — tanlangan davr uchun bitta fayl: yig'ma ko'rsatkichlar
     (ekrandagi bilan bir xil) va ro'yxatlarning TO'LIQ ko'rinishi. Jadvallar
     ekranda sahifalab keladi, shuning uchun ro'yxatlar shu yerda, tugma
     bosilganda, oxirigacha yuklab olinadi. */
  const { can } = usePermissions()
  const canExport = can(...EXPORT_PERMISSIONS)
  const [exporting, setExporting] = useState(false)
  const exportExcel = async () => {
    if (!summary) return
    setExporting(true)
    try {
      const range = { date_from: dateFrom || undefined, date_to: dateTo || undefined }
      const [payments, invoices, expenses, penalties, staff] = await Promise.all([
        fetchAllRows<PaymentRecord>("/finance/payments", { ...range, include_shop: true }),
        fetchAllRows<Invoice>("/finance/invoices", { ...range, status: statusFilter || undefined }),
        fetchAllRows<Expense>("/expenses/", range),
        api.get<PenaltyJournal>("/finance/penalties", { params: range }).then((r) => r.data?.items ?? []),
        // Xodimlar hisoboti (ish vaqti va pul); olinmasa — fayl usiz chiqadi
        api
          .get<StaffReport>("/finance/by-staff", { params: { ...range, work: true } })
          .then((r) => r.data?.items ?? [])
          .catch(() => []),
      ])
      await downloadXlsx(
        `${tr("Moliya hisoboti")} ${periodLabel(dateFrom, dateTo)}`,
        financeSheets({ from: dateFrom, to: dateTo, summary, methodRows, payments, invoices, expenses, penalties, staff })
      )
    } catch (err) {
      alert(exportErrorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">{tr("Moliya")}</h1>
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    )
  }

  if (isError || !summary) {
    return <div>{tr("Xatolik yuz berdi. Iltimos qayta urining.")}</div>
  }

  const expensesTotal = summary.expense_total
  const expenseCategories = summary.expense_categories

  /* Davr yakuni. Ilgari bu ifoda uch joyda takrorlanardi — qiymat, rang va
     belgi uchun alohida; bittasini o'zgartirib qolganlarini unutish oson
     edi. */
  const netResult = summary.income + summary.shop_revenue - expensesTotal
  const netPositive = netResult >= 0
  /* Davrda jarima uchun OLINGAN pul. U "Tushum" ichida allaqachon bor —
     bron to'lovi bo'lib yoziladi, shuning uchun sof natijaga qo'shilmaydi,
     faqat "shu jumladan" deb ajratib ko'rsatiladi (eski server bu maydonni
     yubormasa — 0, ko'rinmaydi). */
  const penaltyPaid = Number(summary.penalty_paid || 0)

  const cards = [
    {
      label: tr("Tushum (to'lovlar)"),
      value: tr("{{income}} So'm", { income: fmt(summary.income) }),
      sub: tr("{{payment_count}} ta to'lov", { payment_count: summary.payment_count }),
      icon: Wallet,
      accent: "bg-emerald-50 text-emerald-600",
    },
    {
      label: tr("Hisob-fakturalar"),
      value: tr("{{invoice_total}} So'm", { invoice_total: fmt(summary.invoice_total) }),
      sub:
        summary.invoice_discount > 0
          ? tr("{{invoice_count}} ta hujjat · chegirma −{{invoice_discount}} So'm", { invoice_count: summary.invoice_count, invoice_discount: fmt(summary.invoice_discount) })
          : tr("{{invoice_count}} ta hujjat", { invoice_count: summary.invoice_count }),
      icon: ReceiptText,
      accent: "bg-blue-50 text-blue-600",
    },
    {
      label: tr("To'langan"),
      value: tr("{{invoice_paid}} So'm", { invoice_paid: fmt(summary.invoice_paid) }),
      sub: tr("hisob-fakturalar bo'yicha"),
      icon: CircleDollarSign,
      accent: "bg-sky-50 text-sky-600",
    },
    {
      label: tr("Qarzdorlik"),
      value: tr("{{debt}} So'm", { debt: fmt(summary.debt) }),
      sub: tr("to'lanmagan qoldiq"),
      icon: AlertCircle,
      accent: "bg-amber-50 text-amber-600",
    },
    {
      label: tr("Do'kon tushumi"),
      value: tr("{{shop_revenue}} So'm", { shop_revenue: fmt(summary.shop_revenue) }),
      sub: tr("{{shop_paid_count}} ta to'langan sotuv", { shop_paid_count: summary.shop_paid_count }),
      icon: Store,
      accent: "bg-violet-50 text-violet-600",
    },
    {
      label: tr("Do'kon qarzi (bronda)"),
      value: tr("{{shop_debt}} So'm", { shop_debt: fmt(summary.shop_debt) }),
      sub: tr("{{shop_debt_count}} ta to'lanmagan sotuv", { shop_debt_count: summary.shop_debt_count }),
      icon: BedDouble,
      accent: "bg-orange-50 text-orange-600",
    },
    {
      label: tr("Naqd qoldiq"),
      value: tr("{{cashOnHand}} So'm", { cashOnHand: fmt(cashOnHand) }),
      sub: tr("naqd tushum {{income}} − naqd xarajat {{expense}}", {
        income: fmt(cash.income),
        expense: fmt(cash.expense),
      }),
      icon: Banknote,
      accent: "bg-emerald-50 text-emerald-600",
    },
    ...(summary.refunds > 0
      ? [
          {
            label: tr("Qaytarilgan"),
            value: tr("{{refunds}} So'm", { refunds: fmt(summary.refunds) }),
            sub: tr("tushumdan allaqachon ayirilgan"),
            icon: Undo2,
            accent: "bg-rose-50 text-rose-600",
          },
        ]
      : []),
    // Jarimalar — davrda yozilganlari (bekor qilinganlarsiz). Pul bron
    // qarziga qo'shiladi, to'langanda "Tushum" ga kiradi; davrda jarima
    // uchun qancha olingani (`penalty_paid`) pastda ko'rsatiladi
    ...(Number(summary.penalty_count || 0) > 0 || penaltyPaid > 0
      ? [
          {
            label: tr("Jarimalar"),
            value: tr("{{penalty_total}} So'm", { penalty_total: fmt(Number(summary.penalty_total || 0)) }),
            sub:
              penaltyPaid > 0
                ? tr("{{count}} ta jarima · to'langani {{paid}} So'm", {
                    count: Number(summary.penalty_count || 0),
                    paid: fmt(penaltyPaid),
                  })
                : tr("{{count}} ta jarima", { count: Number(summary.penalty_count || 0) }),
            icon: Gavel,
            accent: "bg-rose-50 text-rose-600",
          },
        ]
      : []),
    // Xarajatlar va sof natija — expense ruxsati bo'lganlarga ko'rsatiladi
    ...(canExpenses
      ? [
          {
            label: tr("Xarajatlar"),
            value: tr("{{expensesTotal}} So'm", { expensesTotal: fmt(expensesTotal) }),
            sub: tr("{{expense_count}} ta chiqim", { expense_count: summary.expense_count }),
            icon: TrendingDown,
            accent: "bg-red-50 text-red-600",
          },
        ]
      : []),
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tr("Moliya")}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {dateFrom || dateTo
              ? tr("Hisobot davri: {{v}} — {{v2}}", { v: dateFrom || "...", v2: dateTo || "..." })
              : tr("Hisobot davri: barcha davr")}
          </p>
        </div>
        {canExport && (
          <Button
            variant="outline"
            onClick={exportExcel}
            disabled={exporting}
            title={tr("Davr hisobotini Excel fayliga yuklab olish: umumiy ko'rsatkichlar, to'lovlar, hisob-fakturalar, xarajatlar va jarimalar")}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4 mr-2" />
            )}
            {tr("Excelga yuklash")}
          </Button>
        )}
      </div>

      {/* Davr tanlash: tez tugmalar + "dan / gacha" sanalar */}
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
        {/* Bitta kalendar: oraliq ikki bosishda tanlanadi (boshlanish, tugash);
            tez tugmalar kalendar ichida ham bor, aniq sana qo'lda — pastdagi
            maydonlarda. Tanlov qo'lda o'zgartirilsa tez tugma tanlovi
            yechiladi (editRange) */}
        <DateRangePicker
          value={{ from: dateFrom, to: dateTo }}
          onChange={editRange}
          presets={presets}
          presetKey={presetKey}
          onPreset={selectPreset}
        />
      </div>

      {/* BO'LIM MENYUSI va tanlangan bo'lim. Faqat ochilgani chiziladi va
          so'rov yuboradi — sahifaning og'irligi shu yerda hal bo'ladi. */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <FinanceNav
          active={section}
          onSelect={setSection}
          counts={{
            payments: summary.payment_count,
            invoices: summary.invoice_count,
            shop: summary.shop_paid_count + summary.shop_debt_count,
            ...(summary.penalty_count !== undefined
              ? { penalties: Number(summary.penalty_count || 0) }
              : {}),
          }}
        />

        <div className="min-w-0 flex-1 space-y-4">
          {/* Bo'lim sarlavhasi — nima ko'rsatilayotgani bir qatorda */}
          <div>
            <h2 className="text-lg font-bold tracking-tight text-gray-900">
              {activeSection.label}
            </h2>
            <p className="mt-0.5 text-sm text-gray-500">{activeSection.desc}</p>
          </div>

          {section === "overview" && (
            <div className="space-y-6">
              {/* KASSADA HOZIR — davrga bog'liq emas, jonli ko'rsatkich
                  (ochiq smenalar kassasi). Faqat administrator va menejer
                  ko'radi; ruxsat bo'lmasa karta chiqmaydi */}
              <CashNowCard />

              {/* Hisobot kartalari.

                  Yon menyu 240px joy oladi, shuning uchun to'rt ustun
                  faqat xl dan boshlab: undan tor ekranda summa ustunga
                  sig'may qisqarib qolardi. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {cards.map((c) => (
                  <div
                    key={c.label}
                    className="rounded-lg border bg-white p-4 flex items-start gap-3"
                  >
                    <span
                      className={cn(
                        "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg",
                        c.accent
                      )}
                    >
                      <c.icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-gray-500">{c.label}</p>
                      <p className="text-lg font-bold text-gray-900 truncate">{c.value}</p>
                      <p className="text-[11px] text-gray-400">{c.sub}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* DAVR YAKUNI — qolgan kartalardan ataylab boshqacha: bu ularning
                  xulosasi, ular bilan bir qatorda turadigan yana bitta raqam emas.
                  Shuning uchun to'liq kenglik, kattaroq shrift va belgisiga qarab
                  rang. Tarkibiy qismlari yonida yozilgan: xodim raqam qayerdan
                  chiqqanini kartalarni qo'shib chiqmasdan ko'radi. */}
              {canExpenses && (
                <div
                  className={cn(
                    "rounded-xl border-2 p-5",
                    netPositive
                      ? "border-emerald-200 bg-emerald-50/60"
                      : "border-red-200 bg-red-50/60"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl",
                          netPositive
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-red-100 text-red-700"
                        )}
                      >
                        {netPositive ? (
                          <TrendingUp className="h-6 w-6" />
                        ) : (
                          <TrendingDown className="h-6 w-6" />
                        )}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-gray-600">{tr("Sof natija")}</p>
                        <p
                          className={cn(
                            "text-2xl sm:text-3xl font-bold tabular-nums leading-tight",
                            netPositive ? "text-emerald-700" : "text-red-700"
                          )}
                        >
                          {tr("{{netResult}} So'm", { netResult: fmt(netResult) })}
                        </p>
                      </div>
                    </div>

                    {/* Hisob-kitobi — qaysi raqamlardan yig'ilgani */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                      <span className="whitespace-nowrap">
                        {tr("Tushum")}{" "}
                        <b className="font-semibold text-gray-700 tabular-nums">
                          {fmt(summary.income)}
                        </b>
                      </span>
                      {/* Jarima puli tushum ICHIDA — qo'shiluvchi emas, izoh */}
                      {penaltyPaid > 0 && (
                        <span className="whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">
                          {tr("shu jumladan jarimalar {{paid}}", { paid: fmt(penaltyPaid) })}
                        </span>
                      )}
                      <span className="text-gray-300">+</span>
                      <span className="whitespace-nowrap">
                        {tr("Do'kon")}{" "}
                        <b className="font-semibold text-gray-700 tabular-nums">
                          {fmt(summary.shop_revenue)}
                        </b>
                      </span>
                      <span className="text-gray-300">−</span>
                      <span className="whitespace-nowrap">
                        {tr("Xarajat")}{" "}
                        <b className="font-semibold text-gray-700 tabular-nums">
                          {fmt(expensesTotal)}
                        </b>
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* QARZDORLAR — sahifaning yuqori qismida, davr yakunidan keyin.

                  Bu olinmagan pul, ya'ni sarlavha raqamlari bilan bir qatorda
                  turadigan ma'lumot. Pastda, jadvallar orasida turganda u ko'zga
                  tashlanmasdi — xodim sahifani oxirigacha aylantirmaydi.

                  Tanlangan davrga BOG'LANMAGAN va bu ataylab: qarz davr hodisasi
                  emas, joriy holat. Ilgari u davr bilan cheklangan edi va "Bugun"
                  tanlanganda ro'yxat deyarli doim bo'sh chiqardi. */}
              <DebtorsPanel title={tr("Qarzdorlar (bronlar bo'yicha)")} initialLimit={6} />

              {/* To'lov usullari bo'yicha to'liq tafsilot */}
              <div className="overflow-hidden rounded-lg border bg-white">
                <div className="flex items-center justify-between border-b px-4 py-3">
                  <h2 className="text-lg font-bold tracking-tight">
                    {tr("To'lov usullari bo'yicha")}
                  </h2>
                  <span className="text-xs text-gray-400">
                    {tr("qaytarimlar tushumdan ayirilgan")}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-sm">
                    <thead>
                      <tr className="border-b bg-gray-50/80 text-left">
                        <MethodHead column="label" sort={methodSort} onSort={sortMethods} align="left">
                          {tr("Usul")}
                        </MethodHead>
                        <MethodHead column="pay" sort={methodSort} onSort={sortMethods}>
                          {tr("Bron to'lovlari")}
                        </MethodHead>
                        <MethodHead column="shop" sort={methodSort} onSort={sortMethods}>
                          {tr("Do'kon")}
                        </MethodHead>
                        <MethodHead column="income" sort={methodSort} onSort={sortMethods}>
                          {tr("Jami tushum")}
                        </MethodHead>
                        <MethodHead column="expense" sort={methodSort} onSort={sortMethods}>
                          {tr("Xarajat")}
                        </MethodHead>
                        <MethodHead column="net" sort={methodSort} onSort={sortMethods}>
                          {tr("Sof")}
                        </MethodHead>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {methodRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-8 text-center text-sm text-gray-400"
                          >
                            {tr("Tanlangan davrda pul harakati bo'lmagan")}
                          </td>
                        </tr>
                      ) : (
                        sortedMethodRows.map((row) => (
                          <tr key={row.key}>
                            <td className="px-4 py-2 font-medium text-gray-800">
                              {row.label}
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                              {row.pay ? fmt(row.pay) : "—"}
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                              {row.shop ? fmt(row.shop) : "—"}
                            </td>
                            <td className="px-4 py-2 text-right font-semibold tabular-nums text-emerald-600">
                              {fmt(row.income)}
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums text-red-600">
                              {row.expense ? fmt(row.expense) : "—"}
                            </td>
                            <td
                              className={cn(
                                "px-4 py-2 text-right font-semibold tabular-nums",
                                row.net < 0 ? "text-red-600" : "text-gray-900"
                              )}
                            >
                              {fmt(row.net)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {methodRows.length > 0 && (
                      <tfoot>
                        <tr className="border-t-2 bg-gray-50/60 font-semibold">
                          <td className="px-4 py-2">{tr("Jami")}</td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {fmt(methodTotals.pay)}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {fmt(methodTotals.shop)}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums text-emerald-600">
                            {fmt(methodTotals.income)}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums text-red-600">
                            {fmt(methodTotals.expense)}
                          </td>
                          <td
                            className={cn(
                              "px-4 py-2 text-right tabular-nums",
                              methodTotals.net < 0 ? "text-red-600" : "text-emerald-700"
                            )}
                          >
                            {fmt(methodTotals.net)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
                {summary.shop_debt > 0 && (
                  <p className="border-t px-4 py-2.5 text-xs text-gray-500">
                    {tr("Bronga yozilgan {{shop_debt_count}} ta to'lanmagan do'kon savdosi ({{shop_debt}} so'm) tushumga kirmagan — pul hali olinmagan.", { shop_debt_count: summary.shop_debt_count, shop_debt: fmt(summary.shop_debt) })}
                  </p>
                )}
              </div>

              {/* Xarajatlar toifalari — pul qayerga ketgani */}
              {expenseCategories.length > 0 && (
                <div className="overflow-hidden rounded-lg border bg-white">
                  <div className="flex items-center justify-between border-b px-4 py-3">
                    <h2 className="text-lg font-bold tracking-tight">{tr("Xarajatlar toifasi")}</h2>
                    <span className="text-xs text-gray-400">
                      {tr("jami {{expensesTotal}} So'm", { expensesTotal: fmt(expensesTotal) })}
                    </span>
                  </div>
                  <ul className="divide-y divide-gray-100">
                    {expenseCategories.map((c) => {
                      // c.name bazadagi o'zbekcha kategoriya (i18n:keys; bo'shi
                      // serverda "Boshqa") — kalit sifatida o'zi, ekranda tr(c.name)
                      const share = expensesTotal > 0 ? (c.total / expensesTotal) * 100 : 0
                      return (
                        <li key={c.name} className="flex items-center gap-3 px-4 py-2.5">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-gray-800">
                              {tr(c.name)}
                            </span>
                            <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                              <span
                                className="block h-full rounded-full bg-red-400"
                                style={{ width: `${share}%` }}
                              />
                            </span>
                          </span>
                          <span className="flex-shrink-0 text-right">
                            <span className="block text-sm font-bold tabular-nums text-gray-900">
                              {tr("{{total}} So'm", { total: fmt(c.total) })}
                            </span>
                            <span className="block text-[11px] text-gray-400">
                              {tr("{{count}} ta · {{share}}%", { count: c.count, share: share.toFixed(0) })}
                            </span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}

          {section === "payments" && (
            <PaymentsSection dateFrom={dateFrom} dateTo={dateTo} />
          )}

          {section === "shop" && (
            <div className="space-y-8">
              {/* Foyda va zarar — ruxsati borlarga (administrator, moliya,
                  do'kon boshqaruvchisi); qolganlarga panel ko'rinmaydi */}
              <ShopProfitPanel dateFrom={dateFrom} dateTo={dateTo} />
              <ShopSection dateFrom={dateFrom} dateTo={dateTo} />
            </div>
          )}

          {section === "penalties" && (
            <PenaltiesSection dateFrom={dateFrom} dateTo={dateTo} />
          )}

          {section === "invoices" && (
            <InvoicesSection
              dateFrom={dateFrom}
              dateTo={dateTo}
              status={statusFilter}
              onStatus={setStatusFilter}
            />
          )}
        </div>
      </div>
    </div>
  )
}
