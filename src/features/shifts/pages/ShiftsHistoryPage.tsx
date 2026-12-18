import { useEffect, useMemo, useState } from "react"
import { format } from "date-fns"
import {
  History,
  Search,
  Wallet,
  AlertTriangle,
  ArrowRightLeft,
  Pencil,
  Loader2,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  TrendingUp,
  TrendingDown,
  Clock,
  Users,
  ShieldAlert,
  Filter,
  X,
  CreditCard,
  Globe,
  Landmark,
} from "lucide-react"
import {
  useShiftHistory,
  useShiftSettings,
  useCorrectShift,
  type ShiftSession,
} from "../api/shifts"
import { usePermissions } from "@/lib/permissions"
import { CashNowCard } from "../components/CashNowCard"
import { StaffReportPanel } from "@/features/finance/components/StaffReportPanel"
import { HandoversSection } from "../components/HandoversSection"
import { NonCashMethods } from "../components/NonCashMethods"
import { hasNonCashIncome, methodTotals } from "../lib/methodSummary"
import { paymentMethodLabel } from "@/lib/paymentMethods"
import { apiErrorMessage } from "@/lib/apiError"
import { Input } from "@/components/ui/input"
import { DateRangePicker } from "@/components/ui/date-range-picker"
import { buildDatePresets, resolveDateRange, type DatePreset } from "@/lib/datePresets"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { tr, trc } from "@/i18n"

const fmt = (n: number | null | undefined) => Number(n || 0).toLocaleString()

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: tr("Faol"),
  PENDING_HANDOVER: tr("Topshirilmoqda"),
  CLOSED: tr("Yopilgan"),
}

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700",
  PENDING_HANDOVER: "bg-amber-100 text-amber-700",
  CLOSED: "bg-slate-100 text-slate-600",
}

// Sessiya davomiyligi daqiqalarda (saralash va o'rtacha uchun)
/** Sessiyada pul sanalganmi (farq, tuzatish shunga bog'liq). Smena
 *  tugallanishida kunlik kesimda yopilgan qismda (`kept_in_drawer`) pul
 *  sanalmagan — kassa butunligicha keyingi sessiyaga o'tgan. */
const isCounted = (s: ShiftSession): boolean => s.status === "CLOSED" && !s.kept_in_drawer

/** Kesim momentida yopilgan sessiya belgisi: nima sababdan shunday yopilgan */
const cutBadge = (s: ShiftSession): string =>
  s.prev_shift_cash
    ? tr("oldingi smena puli")
    : s.kept_in_drawer
      ? tr("kesimda yopilgan")
      : tr("kesim bo'yicha")

const durationMins = (s: ShiftSession): number => {
  if (!s.started_at) return 0
  const from = new Date(s.started_at).getTime()
  const to = s.ended_at ? new Date(s.ended_at).getTime() : Date.now()
  return Math.max(0, Math.round((to - from) / 60000))
}

const durationLabel = (mins: number): string => {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? tr("{{h}} s {{m}} d", { h, m }) : tr("{{m}} d", { m })
}

type SortKey =
  | "user"
  | "started_at"
  | "ended_at"
  | "duration"
  | "opening"
  | "expected"
  | "counted"
  | "diff"

type StatusFilter = "ALL" | "ACTIVE" | "PENDING_HANDOVER" | "CLOSED"

const selectClass =
  "flex h-9 items-center rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-400"

/* Smenalar tarixi — admin va menejer (shift.force_close) uchun: saralash,
   filtrlash, statistika, xodimlar kesimi va sanalgan summani tuzatish (audit
   bilan). Oddiy xodim ochsa backend faqat o'z sessiyalarini qaytaradi. */
export const ShiftsHistoryPage = () => {
  const { data: sessions = [], isLoading } = useShiftHistory(200)
  const { data: settings } = useShiftSettings()
  const { isAdmin, can } = usePermissions()
  const canEdit = isAdmin || can("shift.force_close")
  const correctMutation = useCorrectShift()

  // --- Filtrlar ---
  const [search, setSearch] = useState("")
  /* Davr: tanlov KALIT sifatida saqlanadi, sanalarga qarab topilmaydi (izoh
     `lib/datePresets.ts` da). Standart — "Barcha davr", ya'ni chegara yo'q.
     Kalendardan tanlansa kalit yechiladi va qo'lda tanlangan oraliq ishlaydi. */
  const [presetKey, setPresetKey] = useState<string | null>("all")
  const [customRange, setCustomRange] = useState({ from: "", to: "" })
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL")
  const [onlyDiff, setOnlyDiff] = useState(false)
  const [onlyForced, setOnlyForced] = useState(false)
  const [onlyCorrected, setOnlyCorrected] = useState(false)
  // Bitta xodimni tanlab faqat uning kassa ma'lumotlarini ko'rish
  const [employeeFilter, setEmployeeFilter] = useState<string>("ALL")

  // Tarixda uchraydigan xodimlar ro'yxati (tanlash uchun)
  const employees = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of sessions) {
      if (!m.has(s.user_id)) m.set(s.user_id, s.user_name || "—")
    }
    return [...m.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [sessions])

  const selectedEmployee = employees.find((e) => e.id === employeeFilter) || null

  // Tanlangan xodim ro'yxatdan yo'qolsa (ma'lumot yangilanganda) filtr
  // "osilib" qolmasligi uchun avtomatik tozalanadi
  useEffect(() => {
    if (
      employeeFilter !== "ALL" &&
      employees.length > 0 &&
      !employees.some((e) => e.id === employeeFilter)
    ) {
      setEmployeeFilter("ALL")
    }
  }, [employees, employeeFilter])

  // Tez tanlovlar: bugun, kecha, oxirgi 7 va 30 kun, barcha davr. Smenalar
  // oy chegarasiga bog'liq emas — "Shu oy" o'rniga oxirgi 30 kun
  const presets = buildDatePresets(new Date(), {
    withYesterday: true,
    rollingMonth: true,
  })
  const { from: dateFrom, to: dateTo } = resolveDateRange(
    presets,
    presetKey,
    customRange
  )

  const selectPreset = (p: DatePreset) => {
    setPresetKey(p.key)
    setCustomRange({ from: p.from, to: p.to })
  }

  const editRange = (next: { from: string; to: string }) => {
    setCustomRange(next)
    setPresetKey(null)
  }

  const hasFilters =
    employeeFilter !== "ALL" ||
    !!dateFrom ||
    !!dateTo ||
    statusFilter !== "ALL" ||
    onlyDiff ||
    onlyForced ||
    onlyCorrected ||
    !!search.trim()

  const clearFilters = () => {
    setSearch("")
    setPresetKey("all")
    setCustomRange({ from: "", to: "" })
    setStatusFilter("ALL")
    setOnlyDiff(false)
    setOnlyForced(false)
    setOnlyCorrected(false)
    setEmployeeFilter("ALL")
  }

  // --- Saralash ---
  const [sortKey, setSortKey] = useState<SortKey>("started_at")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      setSortDir(key === "user" ? "asc" : "desc")
    }
  }

  // Xodim tanlovidan TASHQARI barcha filtrlar — "Xodimlar kesimi" jadvali
  // shu to'plamdan quriladi (tanlangan xodim belgilanadi, qolganlar yo'qolmaydi)
  const filteredBase = useMemo(() => {
    return sessions.filter((s) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase()
        const hit =
          (s.user_name || "").toLowerCase().includes(q) ||
          (s.accepted_by_name || "").toLowerCase().includes(q) ||
          (s.closed_by_name || "").toLowerCase().includes(q)
        if (!hit) return false
      }
      // Sana oralig'i faol bo'lsa, boshlanish vaqti yo'q sessiya ham chiqmaydi
      if (dateFrom || dateTo) {
        if (!s.started_at) return false
        const day = format(new Date(s.started_at), "yyyy-MM-dd")
        if (dateFrom && day < dateFrom) return false
        if (dateTo && day > dateTo) return false
      }
      if (statusFilter !== "ALL" && s.status !== statusFilter) return false
      if (onlyDiff && !(s.status === "CLOSED" && Number(s.cash_diff || 0) !== 0))
        return false
      if (onlyForced && !s.force_closed) return false
      if (onlyCorrected && !(s.corrections && s.corrections.length > 0)) return false
      return true
    })
  }, [sessions, search, dateFrom, dateTo, statusFilter, onlyDiff, onlyForced, onlyCorrected])

  // Yakuniy to'plam: tanlangan xodim ham qo'llanadi (statistika va jadval uchun)
  const filtered = useMemo(
    () =>
      employeeFilter === "ALL"
        ? filteredBase
        : filteredBase.filter((s) => s.user_id === employeeFilter),
    [filteredBase, employeeFilter]
  )

  const sorted = useMemo(() => {
    const val = (s: ShiftSession): number | string => {
      switch (sortKey) {
        case "user":
          return (s.user_name || "").toLowerCase()
        case "started_at":
          return s.started_at ? new Date(s.started_at).getTime() : 0
        case "ended_at":
          return s.ended_at ? new Date(s.ended_at).getTime() : 0
        case "duration":
          return durationMins(s)
        case "opening":
          return Number(s.opening_cash || 0)
        case "expected":
          return Number(s.expected_cash ?? -Infinity)
        case "counted":
          return Number(s.counted_cash ?? -Infinity)
        case "diff":
          return s.status === "CLOSED" ? Number(s.cash_diff || 0) : -Infinity
      }
    }
    const dir = sortDir === "asc" ? 1 : -1
    return [...filtered].sort((a, b) => {
      const av = val(a)
      const bv = val(b)
      if (av < bv) return -1 * dir
      if (av > bv) return 1 * dir
      return 0
    })
  }, [filtered, sortKey, sortDir])

  // --- Statistika (filtrlangan to'plam bo'yicha) ---
  const closedF = filtered.filter((s) => s.status === "CLOSED")
  const activeF = filtered.filter((s) => s.status === "ACTIVE").length
  const pendingF = filtered.filter((s) => s.status === "PENDING_HANDOVER").length
  const totalCounted = closedF.reduce((sum, s) => sum + Number(s.counted_cash || 0), 0)
  const shortageList = closedF.filter((s) => Number(s.cash_diff || 0) < 0)
  const surplusList = closedF.filter((s) => Number(s.cash_diff || 0) > 0)
  const shortageTotal = shortageList.reduce((sum, s) => sum + Number(s.cash_diff || 0), 0)
  const surplusTotal = surplusList.reduce((sum, s) => sum + Number(s.cash_diff || 0), 0)
  const forcedCount = filtered.filter((s) => s.force_closed).length
  const correctedCount = filtered.filter(
    (s) => s.corrections && s.corrections.length > 0
  ).length
  const avgDuration =
    closedF.length > 0
      ? Math.round(closedF.reduce((sum, s) => sum + durationMins(s), 0) / closedF.length)
      : 0

  // To'lov usullari bo'yicha yig'indi (yopilgan sessiyalar) — naqd ham,
  // naqdsiz ham (karta/online/o'tkazma). Filtr va xodim tanloviga mos keladi.
  const methodSummary = useMemo(() => methodTotals(closedF), [closedF])
  const methodTiles = [
    {
      key: "CASH",
      label: paymentMethodLabel("CASH"),
      icon: Wallet,
      accent: "bg-emerald-50 text-emerald-600",
      amount: methodSummary.CASH,
      sub:
        methodSummary.cashExpenses > 0
          ? tr("xarajat: {{v}} so'm", { v: fmt(methodSummary.cashExpenses) })
          : null,
    },
    {
      key: "CARD",
      label: paymentMethodLabel("CARD"),
      icon: CreditCard,
      accent: "bg-blue-50 text-blue-600",
      amount: methodSummary.CARD,
      sub: null,
    },
    {
      key: "ONLINE",
      label: paymentMethodLabel("ONLINE"),
      icon: Globe,
      accent: "bg-violet-50 text-violet-600",
      amount: methodSummary.ONLINE,
      sub: null,
    },
    {
      key: "BANK_TRANSFER",
      label: paymentMethodLabel("BANK_TRANSFER"),
      icon: Landmark,
      accent: "bg-amber-50 text-amber-600",
      amount: methodSummary.BANK_TRANSFER,
      sub: null,
    },
  ]
  if (methodSummary.OTHER > 0) {
    methodTiles.push({
      key: "OTHER",
      label: tr("Boshqa usul"),
      icon: ArrowRightLeft,
      accent: "bg-gray-50 text-gray-500",
      amount: methodSummary.OTHER,
      sub: null,
    })
  }

  // Xodimlar kesimi: har xodim bo'yicha jami sessiya, sanalgan, kamomad/ortiqcha.
  // filteredBase'dan quriladi — bitta xodim tanlanganda ham hammasi ko'rinib,
  // tanlangani belgilangan holda qoladi (qatorni bosib tanlash/bekor qilish).
  const byEmployee = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string
        name: string
        count: number
        counted: number
        shortage: number
        surplus: number
      }
    >()
    for (const s of filteredBase) {
      const row = map.get(s.user_id) || {
        id: s.user_id,
        name: s.user_name || "—",
        count: 0,
        counted: 0,
        shortage: 0,
        surplus: 0,
      }
      row.count += 1
      if (s.status === "CLOSED") {
        row.counted += Number(s.counted_cash || 0)
        const d = Number(s.cash_diff || 0)
        if (d < 0) row.shortage += d
        if (d > 0) row.surplus += d
      }
      map.set(s.user_id, row)
    }
    // Eng katta kamomad birinchi ko'rinadi
    return [...map.values()].sort((a, b) => a.shortage - b.shortage)
  }, [filteredBase])

  // --- To'liq ma'lumot dialogi (qatorga bosilganda) ---
  const [detailTarget, setDetailTarget] = useState<ShiftSession | null>(null)

  // --- Tuzatish dialogi ---
  const [editTarget, setEditTarget] = useState<ShiftSession | null>(null)
  const [newCounted, setNewCounted] = useState("")
  const [editNote, setEditNote] = useState("")
  const [editError, setEditError] = useState<string | null>(null)

  const openEdit = (s: ShiftSession) => {
    setEditTarget(s)
    setNewCounted(String(s.counted_cash ?? ""))
    setEditNote("")
    setEditError(null)
  }

  const submitEdit = async () => {
    if (!editTarget) return
    // Bo'sh maydon Number("")=0 bo'lib jimgina o'tib ketmasligi kerak
    if (newCounted.trim() === "") {
      setEditError(tr("Yangi summani kiriting"))
      return
    }
    const n = Number(newCounted.replace(/\s/g, ""))
    if (Number.isNaN(n) || n < 0) {
      setEditError(tr("Yangi summani to'g'ri kiriting"))
      return
    }
    if (editNote.trim().length < 3) {
      setEditError(tr("Tuzatish sababini yozing (izoh majburiy)"))
      return
    }
    setEditError(null)
    try {
      await correctMutation.mutateAsync({
        session_id: editTarget.id,
        counted_cash: n,
        note: editNote.trim(),
      })
      setEditTarget(null)
    } catch (e) {
      setEditError(apiErrorMessage(e))
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">{tr("Smenalar tarixi")}</h1>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  }

  const correctionTitle = (s: ShiftSession) =>
    (s.corrections || [])
      .map(
        (c) =>
          `${c.corrected_by_name || "?"} (${format(
            new Date(c.corrected_at),
            "dd.MM HH:mm"
          )}): ${fmt(c.old_counted_cash)} → ${fmt(c.new_counted_cash)} — ${c.note}`
      )
      .join("\n")

  const SortHead = ({
    label,
    k,
    right,
  }: {
    label: string
    k: SortKey
    right?: boolean
  }) => (
    <TableHead className={cn(right && "text-right")}>
      <button
        type="button"
        onClick={() => toggleSort(k)}
        className={cn(
          "inline-flex items-center gap-1 transition-colors hover:text-gray-900",
          sortKey === k ? "font-semibold text-primary-700" : ""
        )}
      >
        {label}
        {sortKey === k ? (
          sortDir === "asc" ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </TableHead>
  )

  const stats = [
    {
      icon: History,
      accent: "bg-primary-50 text-primary-600",
      label: tr("Sessiyalar"),
      value: tr("{{count}} ta", { count: filtered.length }),
      sub: tr("{{activeF}} faol · {{pendingF}} topshirilmoqda", { activeF, pendingF }),
    },
    {
      icon: Wallet,
      accent: "bg-emerald-50 text-emerald-600",
      label: tr("Jami sanalgan (yopilgan)"),
      value: tr("{{totalCounted}} so'm", { totalCounted: fmt(totalCounted) }),
      sub: tr("{{count}} ta yopilgan sessiya", { count: closedF.length }),
    },
    {
      icon: TrendingDown,
      accent: shortageList.length ? "bg-red-50 text-red-500" : "bg-gray-50 text-gray-400",
      label: tr("Kamomad"),
      value: tr("{{shortageTotal}} so'm", { shortageTotal: fmt(shortageTotal) }),
      sub: tr("{{count}} ta sessiyada", { count: shortageList.length }),
    },
    {
      icon: TrendingUp,
      accent: surplusList.length
        ? "bg-amber-50 text-amber-600"
        : "bg-gray-50 text-gray-400",
      label: tr("Ortiqcha"),
      value: tr("+{{surplusTotal}} so'm", { surplusTotal: fmt(surplusTotal) }),
      sub: tr("{{count}} ta sessiyada", { count: surplusList.length }),
    },
    {
      icon: ShieldAlert,
      accent: forcedCount ? "bg-orange-50 text-orange-600" : "bg-gray-50 text-gray-400",
      label: tr("Majburiy yopilgan"),
      value: tr("{{forcedCount}} ta", { forcedCount }),
      sub: tr("tahrirlangan: {{correctedCount}} ta", { correctedCount }),
    },
    {
      icon: Clock,
      accent: "bg-sky-50 text-sky-600",
      label: tr("O'rtacha davomiylik"),
      value: closedF.length ? durationLabel(avgDuration) : "—",
      sub: tr("yopilgan sessiyalar bo'yicha"),
    },
  ]

  return (
    <div className="space-y-5">
      {/* Sarlavha */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 shadow-lg shadow-primary-500/25">
            <History className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {tr("Smenalar tarixi")}
            </h1>
            <p className="text-sm text-gray-500">
              {tr("Jami {{count}} ta sessiya", { count: sessions.length })}
              {filtered.length !== sessions.length && (
                <span className="font-medium text-primary-700">
                  {" "}{tr("· natija: {{count}} ta", { count: filtered.length })}
                </span>
              )}
              {settings && (
                <span className="text-gray-400">
                  {" "}{tr("· rejim: {{v}} · kesim: {{day_close}}", { v: settings.mode === "cash" ? tr("kassali") : tr("oddiy"), day_close: settings.day_close })}
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* KASSADA HOZIR — ochiq smenalardagi naqd pul (jonli, admin/menejer) */}
      {canEdit && <CashNowCard />}

      {/* Tanlangan xodim banneri — faqat shu xodim kassasi ko'rinmoqda */}
      {selectedEmployee && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-primary-200 bg-primary-50/60 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white">
              {selectedEmployee.name
                .split(" ")
                .map((w) => w[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
            <div>
              <p className="text-sm font-bold text-primary-900">
                {selectedEmployee.name}
              </p>
              <p className="text-xs text-primary-700">
                {tr("Faqat shu xodimning kassa ma'lumotlari ko'rsatilmoqda")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEmployeeFilter("ALL")}
            className="flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-gray-600 ring-1 ring-primary-200 transition-colors hover:text-red-600"
          >
            <X className="h-3.5 w-3.5" />
            {tr("Barcha xodimlar")}
          </button>
        </div>
      )}

      {/* Statistika kartalari (filtrga mos yangilanadi) */}
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border bg-white p-3.5">
            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  "flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg",
                  s.accent
                )}
              >
                <s.icon className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium text-gray-400">
                  {s.label}
                </p>
                <p className="truncate text-sm font-bold text-gray-900">{s.value}</p>
                <p className="truncate text-[11px] text-gray-500">{s.sub}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* TO'LOV USULLARI BO'YICHA TUSHUM — yopilgan smenalardagi naqd va
          naqdsiz (karta/online/o'tkazma) tushum yig'indisi. Filtr va xodim
          tanloviga mos keladi; sessiya oynalari (xodim + vaqt) bo'yicha
          hisoblangani uchun summalar takrorlanmaydi. */}
      {closedF.length > 0 && (
        <section className="rounded-2xl border bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              {tr("To'lov usullari bo'yicha tushum")}
            </p>
            <p className="text-[11px] text-gray-400">
              {tr("yopilgan smenalar bo'yicha — filtr va xodim tanloviga mos")}
            </p>
          </div>
          <div className="mt-2.5 grid gap-3 grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
            {methodTiles.map((m) => (
              <div key={m.key} className="rounded-xl border bg-gray-50/50 p-3">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg",
                      m.accent
                    )}
                  >
                    <m.icon className="h-3.5 w-3.5" />
                  </span>
                  <p className="truncate text-xs font-medium text-gray-500">
                    {m.label}
                  </p>
                </div>
                <p className="mt-1.5 truncate text-base font-bold tabular-nums text-gray-900">
                  {tr("{{v}} so'm", { v: fmt(m.amount) })}
                </p>
                {m.sub && (
                  <p className="mt-0.5 truncate text-[11px] text-gray-400">{m.sub}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filtrlar paneli */}
      <div className="rounded-2xl border bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-gray-50/70 px-4 py-2.5">
          <p className="flex items-center gap-2 text-xs font-semibold text-gray-600">
            <Filter className="h-3.5 w-3.5" />
            {tr("Filtrlar")}
            {hasFilters && (
              <span className="rounded-full bg-primary-100 px-2 py-0.5 text-[11px] font-semibold text-primary-700">
                {tr("natija: {{count}} ta", { count: filtered.length })}
              </span>
            )}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1 text-xs font-medium text-gray-400 transition-colors hover:text-red-500"
            >
              <X className="h-3.5 w-3.5" />
              {trc("clear", "Tozalash")}
            </button>
          )}
        </div>

        <div className="space-y-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Xodim tanlash — faqat bitta xodim kassasini ko'rish */}
          <select
            className={cn(selectClass, employeeFilter !== "ALL" && "border-primary-400 ring-1 ring-primary-200")}
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            title={tr("Xodimni tanlang")}
          >
            <option value="ALL">{tr("Barcha xodimlar")}</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          <span className="mx-1 hidden h-4 w-px bg-gray-200 sm:block" />

          {/* Davr: tez tugmalar + bitta kalendar (oraliq ikki bosishda
              tanlanadi). Kalendardan tanlansa tez tugma tanlovi yechiladi
              (editRange) va kalendar tugmasi o'zi yoritiladi */}
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => selectPreset(p)}
              aria-pressed={presetKey === p.key}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                presetKey === p.key
                  ? "border-primary-600 bg-primary-600 text-white"
                  : "border-gray-200 text-gray-600 hover:border-primary-200 hover:bg-primary-50"
              )}
            >
              {p.label}
            </button>
          ))}
          <DateRangePicker
            value={{ from: dateFrom, to: dateTo }}
            onChange={editRange}
            presets={presets}
            presetKey={presetKey}
            onPreset={selectPreset}
            className={cn(
              "h-8 rounded-full text-xs",
              presetKey === null && "border-primary-400 ring-1 ring-primary-200"
            )}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Holat filtrlari */}
          {(
            [
              ["ALL", tr("Barcha holat")],
              ["ACTIVE", tr("Faol")],
              ["PENDING_HANDOVER", tr("Topshirilmoqda")],
              ["CLOSED", tr("Yopilgan")],
            ] as [StatusFilter, string][]
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setStatusFilter(v)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                statusFilter === v
                  ? "bg-primary-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              )}
            >
              {l}
            </button>
          ))}

          <span className="mx-1 h-4 w-px bg-gray-200" />

          {/* Maxsus filtrlar */}
          <button
            type="button"
            onClick={() => setOnlyDiff((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              onlyDiff
                ? "bg-red-600 text-white"
                : "bg-red-50 text-red-600 hover:bg-red-100"
            )}
          >
            <AlertTriangle className="h-3 w-3" />
            {tr("Farqli")}
          </button>
          <button
            type="button"
            onClick={() => setOnlyForced((v) => !v)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              onlyForced
                ? "bg-orange-600 text-white"
                : "bg-orange-50 text-orange-600 hover:bg-orange-100"
            )}
          >
            {tr("Majburiy")}
          </button>
          <button
            type="button"
            onClick={() => setOnlyCorrected((v) => !v)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              onlyCorrected
                ? "bg-amber-500 text-white"
                : "bg-amber-50 text-amber-700 hover:bg-amber-100"
            )}
          >
            {tr("Tahrirlangan")}
          </button>

          {/* Qidiruv */}
          <div className="relative ml-auto min-w-[180px] max-w-xs flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              className="h-8 pl-9 text-xs"
              placeholder={tr("Xodim bo'yicha qidirish...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        </div>
      </div>

      {/* SMENADAN SMENAGA o'tgan pullar — sahifadagi sana va xodim
          filtri bilan (admin/menejer) */}
      {canEdit && (
        <HandoversSection
          dateFrom={dateFrom}
          dateTo={dateTo}
          userId={employeeFilter !== "ALL" ? employeeFilter : null}
        />
      )}

      {/* Xodimlar hisoboti: ish vaqti, qabul qilingan pul va chiqim —
          Moliya → To'lovlar bilan bir xil, sahifadagi davr bo'yicha */}
      {canEdit && <StaffReportPanel dateFrom={dateFrom} dateTo={dateTo} />}

      {/* Xodimlar kesimi — qatorni bosib bitta xodimga fokus qilinadi */}
      {(byEmployee.length > 1 || employeeFilter !== "ALL") && (
        <div className="rounded-2xl border bg-white overflow-hidden">
          <p className="flex items-center gap-2 border-b bg-gray-50/70 px-4 py-2.5 text-xs font-semibold text-gray-600">
            <Users className="h-3.5 w-3.5" />
            {tr("Xodimlar kesimi")}
            <span className="font-normal text-gray-400">
              {tr("— qatorni bosib faqat shu xodimni ko'ring")}
            </span>
          </p>

          {/* MOBIL: xodimlar karta ko'rinishida */}
          <div className="space-y-2 p-2.5 md:hidden">
            {byEmployee.map((e) => (
              <div
                key={e.id}
                role="button"
                tabIndex={0}
                onClick={() =>
                  setEmployeeFilter(employeeFilter === e.id ? "ALL" : e.id)
                }
                onKeyDown={(ev) =>
                  ev.key === "Enter" &&
                  setEmployeeFilter(employeeFilter === e.id ? "ALL" : e.id)
                }
                className={cn(
                  "cursor-pointer rounded-xl border p-3 transition-transform active:scale-[0.99]",
                  employeeFilter === e.id
                    ? "border-primary-300 bg-primary-50/60"
                    : "bg-white"
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                      employeeFilter === e.id
                        ? "bg-primary-600 text-white"
                        : "bg-primary-100 text-primary-700"
                    )}
                  >
                    {e.name
                      .split(" ")
                      .map((w) => w[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <p className="min-w-0 flex-1 truncate font-bold text-gray-900">
                    {e.name}
                  </p>
                  {employeeFilter === e.id && (
                    <span className="rounded-full bg-primary-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      {tr("tanlangan")}
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-center">
                  <div className="rounded-lg bg-gray-50 px-1 py-1.5">
                    <p className="text-[10px] text-gray-400">{tr("Sessiyalar")}</p>
                    <p className="text-xs font-bold tabular-nums text-gray-800">
                      {tr("{{count}} ta", { count: e.count })}
                    </p>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-1 py-1.5">
                    <p className="text-[10px] text-gray-400">{tr("Jami sanalgan")}</p>
                    <p className="truncate text-xs font-bold tabular-nums text-gray-800">
                      {tr("{{counted}} so'm", { counted: fmt(e.counted) })}
                    </p>
                  </div>
                  <div
                    className={cn(
                      "rounded-lg px-1 py-1.5",
                      e.shortage < 0 ? "bg-red-100" : "bg-gray-50"
                    )}
                  >
                    <p
                      className={cn(
                        "text-[10px]",
                        e.shortage < 0 ? "text-red-500" : "text-gray-400"
                      )}
                    >
                      {tr("Kamomad")}
                    </p>
                    <p
                      className={cn(
                        "truncate text-xs font-bold tabular-nums",
                        e.shortage < 0 ? "text-red-600" : "text-gray-400"
                      )}
                    >
                      {e.shortage < 0 ? tr("{{shortage}} so'm", { shortage: fmt(e.shortage) }) : "—"}
                    </p>
                  </div>
                  <div
                    className={cn(
                      "rounded-lg px-1 py-1.5",
                      e.surplus > 0 ? "bg-amber-100" : "bg-gray-50"
                    )}
                  >
                    <p
                      className={cn(
                        "text-[10px]",
                        e.surplus > 0 ? "text-amber-600" : "text-gray-400"
                      )}
                    >
                      {tr("Ortiqcha")}
                    </p>
                    <p
                      className={cn(
                        "truncate text-xs font-bold tabular-nums",
                        e.surplus > 0 ? "text-amber-700" : "text-gray-400"
                      )}
                    >
                      {e.surplus > 0 ? tr("+{{surplus}} so'm", { surplus: fmt(e.surplus) }) : "—"}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* DESKTOP: xodimlar jadvali */}
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr("Xodim")}</TableHead>
                  <TableHead className="text-right">{tr("Sessiyalar")}</TableHead>
                  <TableHead className="text-right">{tr("Jami sanalgan")}</TableHead>
                  <TableHead className="text-right">{tr("Kamomad")}</TableHead>
                  <TableHead className="text-right">{tr("Ortiqcha")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byEmployee.map((e) => (
                  <TableRow
                    key={e.id}
                    onClick={() =>
                      setEmployeeFilter(employeeFilter === e.id ? "ALL" : e.id)
                    }
                    className={cn(
                      "cursor-pointer transition-colors",
                      employeeFilter === e.id
                        ? "bg-primary-50/60 hover:bg-primary-50"
                        : "hover:bg-gray-50"
                    )}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                            employeeFilter === e.id
                              ? "bg-primary-600 text-white"
                              : "bg-primary-100 text-primary-700"
                          )}
                        >
                          {e.name
                            .split(" ")
                            .map((w) => w[0])
                            .join("")
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                        <span className="font-medium text-gray-900">{e.name}</span>
                        {employeeFilter === e.id && (
                          <span className="rounded-full bg-primary-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                            {tr("tanlangan")}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-gray-600">
                      {tr("{{count}} ta", { count: e.count })}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-gray-600">
                      {tr("{{counted}} so'm", { counted: fmt(e.counted) })}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-semibold tabular-nums",
                        e.shortage < 0 ? "text-red-600" : "text-gray-400"
                      )}
                    >
                      {e.shortage < 0 ? tr("{{shortage}} so'm", { shortage: fmt(e.shortage) }) : "—"}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-semibold tabular-nums",
                        e.surplus > 0 ? "text-amber-600" : "text-gray-400"
                      )}
                    >
                      {e.surplus > 0 ? tr("+{{surplus}} so'm", { surplus: fmt(e.surplus) }) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* MOBIL: sessiyalar karta ko'rinishida (jadval faqat desktopda) */}
      <div className="space-y-2.5 md:hidden">
        {/* Mobil saralash boshqaruvi — jadval sarlavhalari o'rnini bosadi */}
        <div className="flex items-center gap-2">
          <select
            className={cn(selectClass, "flex-1")}
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            title={tr("Saralash")}
          >
            <option value="started_at">{tr("Boshlangan vaqti bo'yicha")}</option>
            <option value="ended_at">{tr("Tugagan vaqti bo'yicha")}</option>
            <option value="duration">{tr("Davomiylik bo'yicha")}</option>
            <option value="opening">{tr("Boshlang'ich kassa bo'yicha")}</option>
            <option value="expected">{tr("Kutilgan summa bo'yicha")}</option>
            <option value="counted">{tr("Sanalgan summa bo'yicha")}</option>
            <option value="diff">{tr("Farq bo'yicha")}</option>
            <option value="user">{tr("Xodim ismi bo'yicha")}</option>
          </select>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            className="flex h-9 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-600"
            title={tr("Saralash yo'nalishi")}
          >
            {sortDir === "asc" ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            {sortDir === "asc" ? tr("O'sish") : tr("Kamayish")}
          </button>
        </div>

        {sorted.length === 0 ? (
          <div className="rounded-2xl border border-dashed py-10 text-center text-sm text-gray-400">
            {tr("Sessiyalar topilmadi")}
          </div>
        ) : (
          sorted.map((s) => {
            const diff = Number(s.cash_diff || 0)
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => setDetailTarget(s)}
                onKeyDown={(e) => e.key === "Enter" && setDetailTarget(s)}
                className={cn(
                  "w-full cursor-pointer rounded-2xl border bg-white p-3.5 text-left transition-transform active:scale-[0.99]",
                  s.status === "CLOSED" && diff !== 0 && "border-red-200 bg-red-50/40"
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-700">
                    {(s.user_name || "?")
                      .split(" ")
                      .map((w) => w[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold leading-tight text-gray-900">
                      {s.user_name || "—"}
                    </p>
                    <p className="text-xs text-gray-500">
                      {s.started_at
                        ? format(new Date(s.started_at), "dd.MM HH:mm")
                        : "—"}
                      {" – "}
                      {s.ended_at
                        ? format(new Date(s.ended_at), "dd.MM HH:mm")
                        : tr("davom etmoqda")}
                      {" · "}
                      {durationLabel(durationMins(s))}
                    </p>
                  </div>
                  {canEdit && isCounted(s) && (
                    <button
                      type="button"
                      title={tr("Sanalgan summani tuzatish")}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        openEdit(s)
                      }}
                      className="rounded-md p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      STATUS_STYLES[s.status] || STATUS_STYLES.CLOSED
                    )}
                  >
                    {STATUS_LABELS[s.status] || s.status}
                  </span>
                  {s.force_closed && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-600">
                      {tr("majburiy")}
                    </span>
                  )}
                  {s.handed_at && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600">
                      {cutBadge(s)}
                    </span>
                  )}
                  {s.continue_after_end && (
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                      {tr("davom etgan")}
                    </span>
                  )}
                  {s.corrections && s.corrections.length > 0 && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                      {tr("tahrirlangan")}
                    </span>
                  )}
                </div>

                {/* Kassa qisqacha: kutilgan / sanalgan / farq */}
                <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-lg bg-gray-50 px-1 py-1.5">
                    <p className="text-[10px] text-gray-400">{tr("Kutilgan")}</p>
                    <p className="truncate text-xs font-bold tabular-nums text-gray-800">
                      {s.expected_cash !== null && s.expected_cash !== undefined
                        ? fmt(s.expected_cash)
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-1 py-1.5">
                    <p className="text-[10px] text-gray-400">{tr("Sanalgan")}</p>
                    <p className="truncate text-xs font-bold tabular-nums text-gray-800">
                      {s.counted_cash !== null && s.counted_cash !== undefined
                        ? fmt(s.counted_cash)
                        : "—"}
                    </p>
                  </div>
                  <div
                    className={cn(
                      "rounded-lg px-1 py-1.5",
                      !isCounted(s)
                        ? "bg-gray-50"
                        : diff === 0
                          ? "bg-emerald-50"
                          : "bg-red-100"
                    )}
                  >
                    <p
                      className={cn(
                        "text-[10px]",
                        !isCounted(s)
                          ? "text-gray-400"
                          : diff === 0
                            ? "text-emerald-600"
                            : "text-red-500"
                      )}
                    >
                      {tr("Farq")}
                    </p>
                    <p
                      className={cn(
                        "truncate text-xs font-bold tabular-nums",
                        !isCounted(s)
                          ? "text-gray-400"
                          : diff === 0
                            ? "text-emerald-700"
                            : "text-red-600"
                      )}
                    >
                      {isCounted(s) ? fmt(diff) : "—"}
                    </p>
                  </div>
                </div>

                {(s.accepted_by_name || (s.force_closed && s.closed_by_name)) && (
                  <p className="mt-2 flex items-center gap-1 text-xs text-gray-500">
                    <ArrowRightLeft className="h-3 w-3 text-gray-400" />
                    {s.accepted_by_name
                      ? tr("{{accepted_by_name}} qabul qilgan", { accepted_by_name: s.accepted_by_name })
                      : tr("{{closed_by_name}} majburiy yopgan", { closed_by_name: String(s.closed_by_name) })}
                  </p>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* DESKTOP: sessiyalar jadvali (saralanadigan ustunlar) */}
      <div className="hidden rounded-2xl border bg-white overflow-hidden md:block">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortHead label={tr("Xodim")} k="user" />
                <SortHead label={tr("Boshlangan")} k="started_at" />
                <SortHead label={trc("shift", "Tugagan")} k="ended_at" />
                <SortHead label={tr("Davomiylik")} k="duration" />
                <SortHead label={tr("Boshlang'ich")} k="opening" right />
                <SortHead label={tr("Kutilgan")} k="expected" right />
                <SortHead label={tr("Sanalgan")} k="counted" right />
                <SortHead label={tr("Farq")} k="diff" right />
                <TableHead>{tr("Holat")}</TableHead>
                <TableHead>{tr("Topshirilgan")}</TableHead>
                {canEdit && <TableHead className="text-right">{tr("Amallar")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canEdit ? 11 : 10}
                    className="py-8 text-center text-gray-400"
                  >
                    {tr("Sessiyalar topilmadi")}
                  </TableCell>
                </TableRow>
              ) : (
                sorted.map((s) => {
                  const diff = Number(s.cash_diff || 0)
                  return (
                    <TableRow
                      key={s.id}
                      onClick={() => setDetailTarget(s)}
                      className={cn(
                        "cursor-pointer",
                        s.status === "CLOSED" && diff !== 0
                          ? "bg-red-50/40 hover:bg-red-50/70"
                          : "hover:bg-gray-50"
                      )}
                    >
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary-100 text-[11px] font-bold text-primary-700">
                            {(s.user_name || "?")
                              .split(" ")
                              .map((w) => w[0])
                              .join("")
                              .slice(0, 2)
                              .toUpperCase()}
                          </span>
                          <span className="font-medium text-gray-900">
                            {s.user_name || "—"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-gray-600">
                        {s.started_at
                          ? format(new Date(s.started_at), "dd.MM HH:mm")
                          : "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-gray-600">
                        {s.ended_at
                          ? format(new Date(s.ended_at), "dd.MM HH:mm")
                          : "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-gray-500">
                        {durationLabel(durationMins(s))}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums text-gray-600">
                        {fmt(s.opening_cash)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums text-gray-600">
                        {s.expected_cash !== null && s.expected_cash !== undefined
                          ? fmt(s.expected_cash)
                          : "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums text-gray-600">
                        {s.counted_cash !== null && s.counted_cash !== undefined ? (
                          s.corrections && s.corrections.length > 0 ? (
                            /* Tahrirlangan: asl qiymat o'chirilgan chiziq bilan */
                            <span title={correctionTitle(s)}>
                              <span className="mr-1.5 text-gray-400 line-through">
                                {fmt(s.corrections[0].old_counted_cash)}
                              </span>
                              <span className="font-semibold text-gray-800">
                                {fmt(s.counted_cash)}
                              </span>
                            </span>
                          ) : (
                            fmt(s.counted_cash)
                          )
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "whitespace-nowrap text-right font-semibold tabular-nums",
                          !isCounted(s)
                            ? "text-gray-400"
                            : diff === 0
                              ? "text-emerald-600"
                              : "text-red-600"
                        )}
                      >
                        {isCounted(s) ? fmt(diff) : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[11px] font-medium",
                              STATUS_STYLES[s.status] || STATUS_STYLES.CLOSED
                            )}
                          >
                            {STATUS_LABELS[s.status] || s.status}
                          </span>
                          {s.force_closed && (
                            <span
                              className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-600"
                              title={s.notes || undefined}
                            >
                              {tr("majburiy")}
                            </span>
                          )}
                          {s.handed_at && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600">
                              {cutBadge(s)}
                            </span>
                          )}
                          {s.continue_after_end && (
                            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                              {tr("davom etgan")}
                            </span>
                          )}
                          {s.corrections && s.corrections.length > 0 && (
                            <span
                              className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
                              title={correctionTitle(s)}
                            >
                              {tr("tahrirlangan")}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-gray-600">
                        {s.accepted_by_name ? (
                          <span className="inline-flex items-center gap-1">
                            <ArrowRightLeft className="h-3 w-3 text-gray-400" />
                            {s.accepted_by_name}
                          </span>
                        ) : s.force_closed && s.closed_by_name ? (
                          <span className="text-gray-400">
                            {tr("{{closed_by_name}} yopdi", { closed_by_name: s.closed_by_name })}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-right">
                          {isCounted(s) && (
                            <button
                              type="button"
                              title={tr("Sanalgan summani tuzatish")}
                              onClick={(ev) => {
                                ev.stopPropagation()
                                openEdit(s)
                              }}
                              className="rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
                            >
                              <Pencil className="h-3.5 w-3.5" />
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
        </div>
      </div>

      {/* Sessiya to'liq ma'lumotlari (qatorga bosilganda) */}
      <Dialog open={!!detailTarget} onOpenChange={(o) => !o && setDetailTarget(null)}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[520px]">
          {detailTarget && (
            <>
              {/* Sarlavha: xodim + holat belgilar */}
              <div className="flex items-center gap-3 border-b bg-gray-50/70 px-5 py-4">
                <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary-600 text-sm font-bold text-white">
                  {(detailTarget.user_name || "?")
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <div className="min-w-0">
                  <DialogTitle className="truncate text-base font-bold">
                    {detailTarget.user_name || "—"}
                  </DialogTitle>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        STATUS_STYLES[detailTarget.status] || STATUS_STYLES.CLOSED
                      )}
                    >
                      {STATUS_LABELS[detailTarget.status] || detailTarget.status}
                    </span>
                    {detailTarget.force_closed && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-600">
                        {tr("majburiy yopilgan")}
                      </span>
                    )}
                    {detailTarget.handed_at && (
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600">
                        {cutBadge(detailTarget)}
                      </span>
                    )}
                    {detailTarget.continue_after_end && (
                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                        {tr("davom etgan")}
                      </span>
                    )}
                    {detailTarget.corrections &&
                      detailTarget.corrections.length > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                          {tr("tahrirlangan")}
                        </span>
                      )}
                  </div>
                </div>
              </div>

              <div className="space-y-4 px-5 py-4">
                {/* Vaqtlar */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    [
                      tr("Boshlangan"),
                      detailTarget.started_at
                        ? format(new Date(detailTarget.started_at), "dd.MM HH:mm")
                        : "—",
                    ],
                    [
                      trc("shift", "Tugagan"),
                      detailTarget.ended_at
                        ? format(new Date(detailTarget.ended_at), "dd.MM HH:mm")
                        : "—",
                    ],
                    [tr("Davomiylik"), durationLabel(durationMins(detailTarget))],
                    [
                      tr("Qabul qilingan"),
                      detailTarget.accepted_at
                        ? format(new Date(detailTarget.accepted_at), "dd.MM HH:mm")
                        : "—",
                    ],
                  ].map(([l, v]) => (
                    <div key={l} className="rounded-xl bg-gray-50 px-3 py-2">
                      <p className="text-[11px] text-gray-400">{l}</p>
                      <p className="text-sm font-semibold text-gray-800">{v}</p>
                    </div>
                  ))}
                </div>

                {/* Kunlik kesim bo'yicha topshirilgan: sessiya kesim momentida
                    yopilgan, pul esa keyinroq topshirilgan */}
                {detailTarget.handed_at && (
                  <p className="rounded-xl bg-indigo-50 px-3 py-2 text-xs leading-relaxed text-indigo-600">
                    {detailTarget.prev_shift_cash
                      ? // Oldingi smenalar puli topshirilgan: sessiya o'zi
                        // boshlangan momentda yopilgan
                        tr("Oldingi smenalardan qolgan pul topshirilgan ({{time}}). Xodimning o'z smenasidagi tushum keyingi sessiyada davom etadi.", {
                          time: format(new Date(detailTarget.handed_at), "dd.MM HH:mm"),
                        })
                      : detailTarget.kept_in_drawer
                      ? // Smena tugallanishida kesimda yopilgan qism: pul
                        // sanalmagan va topshirilmagan — kassada qolgan
                        tr("Smena tugallanganda ({{time}}) kunlik kesim bo'yicha yopilgan. Pul sanalmagan va topshirilmagan — kassada qolib, keyingi sessiyaga o'tgan; sanash va farq o'sha sessiyada.", {
                          time: format(new Date(detailTarget.handed_at), "dd.MM HH:mm"),
                        })
                      : tr("Kunlik kesim bo'yicha topshirilgan: sessiya kesim vaqtida yopildi, pul {{time}} da topshirildi. Kesimdan keyingi tushum keyingi sessiyada.", {
                          time: format(new Date(detailTarget.handed_at), "dd.MM HH:mm"),
                        })}
                  </p>
                )}

                {/* Kassa */}
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    {tr("Kassa")}
                  </p>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between rounded-lg bg-gray-50 px-3 py-2">
                      <span className="text-gray-500">{tr("Boshlang'ich")}</span>
                      <span className="font-bold tabular-nums">
                        {tr("{{opening_cash}} so'm", { opening_cash: fmt(detailTarget.opening_cash) })}
                      </span>
                    </div>
                    {/* Kesim bo'yicha topshirishda kassada qoldirilgan qism —
                        "Kutilgan" summadan allaqachon ayirilgan */}
                    {Number(detailTarget.carried_cash || 0) > 0 && (
                      <div className="flex justify-between rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                        <span>{tr("Kassada qoldirildi")}</span>
                        <span className="font-bold tabular-nums">
                          {tr("{{v}} so'm", { v: fmt(detailTarget.carried_cash) })}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between rounded-lg bg-gray-50 px-3 py-2">
                      <span className="text-gray-500">{tr("Kutilgan")}</span>
                      <span className="font-bold tabular-nums">
                        {detailTarget.expected_cash !== null &&
                        detailTarget.expected_cash !== undefined
                          ? tr("{{expected_cash}} so'm", { expected_cash: fmt(detailTarget.expected_cash) })
                          : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between rounded-lg bg-gray-50 px-3 py-2">
                      <span className="text-gray-500">{tr("Sanalgan")}</span>
                      <span className="font-bold tabular-nums">
                        {detailTarget.counted_cash !== null &&
                        detailTarget.counted_cash !== undefined
                          ? tr("{{counted_cash}} so'm", { counted_cash: fmt(detailTarget.counted_cash) })
                          : "—"}
                      </span>
                    </div>
                    <div
                      className={cn(
                        "flex justify-between rounded-lg px-3 py-2",
                        !isCounted(detailTarget)
                          ? "bg-gray-50 text-gray-400"
                          : Number(detailTarget.cash_diff || 0) === 0
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-600"
                      )}
                    >
                      <span>{tr("Farq")}</span>
                      <span className="font-bold tabular-nums">
                        {isCounted(detailTarget)
                          ? tr("{{cash_diff}} so'm{{v}}", { cash_diff: fmt(detailTarget.cash_diff), v: Number(detailTarget.cash_diff || 0) === 0
                                ? tr(" — mos keldi")
                                : "" })
                          : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Naqdsiz to'lovlar — shu smenada qabul qilingan (kassaga
                    kirmaydi, smenadan smenaga o'tmaydi). Faqat summa bo'lsa
                    ko'rsatiladi: tarixda 0 qatorlar shovqin qiladi. */}
                {hasNonCashIncome(detailTarget.methods) && (
                  <NonCashMethods rows={detailTarget.methods} />
                )}

                {/* Topshirilgan / yopgan */}
                {(detailTarget.accepted_by_name || detailTarget.closed_by_name) && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {detailTarget.accepted_by_name && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 font-medium text-sky-700 ring-1 ring-sky-200">
                        <ArrowRightLeft className="h-3 w-3" />
                        {tr("Qabul qilgan: {{accepted_by_name}}", { accepted_by_name: detailTarget.accepted_by_name })}
                      </span>
                    )}
                    {detailTarget.force_closed && detailTarget.closed_by_name && (
                      <span className="rounded-full bg-red-50 px-2.5 py-1 font-medium text-red-600 ring-1 ring-red-200">
                        {tr("Majburiy yopgan: {{closed_by_name}}", { closed_by_name: detailTarget.closed_by_name })}
                      </span>
                    )}
                  </div>
                )}

                {/* Izoh */}
                {detailTarget.notes && (
                  <div className="rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2 text-sm text-gray-600">
                    <p className="text-[11px] font-medium text-gray-400">{tr("Izoh")}</p>
                    <p className="whitespace-pre-line">{detailTarget.notes}</p>
                  </div>
                )}

                {/* Tuzatishlar tarixi — to'liq ro'yxat */}
                {detailTarget.corrections && detailTarget.corrections.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      {tr("Tuzatishlar tarixi")}
                    </p>
                    <div className="space-y-1.5">
                      {detailTarget.corrections.map((c, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-2 text-xs"
                        >
                          <p className="font-semibold text-amber-800">
                            <span className="mr-1 text-gray-400 line-through">
                              {fmt(c.old_counted_cash)}
                            </span>
                            {tr("→ {{new_counted_cash}} so'm", { new_counted_cash: fmt(c.new_counted_cash) })}
                            <span className="ml-2 font-normal text-amber-700/70">
                              {tr("(farq: {{old_diff}} → {{new_diff}})", { old_diff: fmt(c.old_diff), new_diff: fmt(c.new_diff) })}
                            </span>
                          </p>
                          <p className="mt-0.5 text-amber-700/80">
                            {c.corrected_by_name || "—"} ·{" "}
                            {format(new Date(c.corrected_at), "dd.MM.yyyy HH:mm")} —{" "}
                            {c.note}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Futer amallari */}
              <div className="flex justify-end gap-2 border-t bg-gray-50/70 px-5 py-3">
                {canEdit && isCounted(detailTarget) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const t = detailTarget
                      setDetailTarget(null)
                      openEdit(t)
                    }}
                  >
                    <Pencil className="mr-1.5 h-3.5 w-3.5" />
                    {tr("Summani tuzatish")}
                  </Button>
                )}
                <Button onClick={() => setDetailTarget(null)}>{tr("Yopish")}</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Sanalgan summani tuzatish dialogi (admin/menejer, izoh majburiy) */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-amber-600" />
              {tr("Sanalgan summani tuzatish")}
            </DialogTitle>
          </DialogHeader>
          {editTarget && (
            <div className="space-y-3 py-2">
              <p className="text-sm text-gray-600">
                <b>{editTarget.user_name}</b>{" "}{tr("sessiyasi (")}
                {editTarget.started_at &&
                  format(new Date(editTarget.started_at), "dd.MM HH:mm")}
                {tr("). Eski qiymat o'chirilmaydi — tuzatish tarixi bilan birga saqlanadi va jadvalda \"tahrirlangan\" belgisi ko'rinadi.")}
              </p>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-gray-50 px-2.5 py-1 font-medium text-gray-600 ring-1 ring-gray-200">
                  {tr("Kutilgan:")}{" "}
                  <b className="tabular-nums">{fmt(editTarget.expected_cash)}</b>{" "}{tr("so'm")}
                </span>
                <span className="rounded-full bg-gray-50 px-2.5 py-1 font-medium text-gray-600 ring-1 ring-gray-200">
                  {tr("Hozirgi sanalgan:")}{" "}
                  <b className="tabular-nums">{fmt(editTarget.counted_cash)}</b>{" "}{tr("so'm")}
                </span>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">
                  {tr("Yangi sanalgan summa (so'm) *")}
                </label>
                <Input
                  type="number"
                  min={0}
                  value={newCounted}
                  onChange={(e) => setNewCounted(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">
                  {tr("Tuzatish sababi (izoh) *")}
                </label>
                <Input
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder={tr("Masalan: xodim bitta nol ortiqcha yozgan")}
                />
              </div>
              {editError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
                  {editError}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              {tr("Bekor qilish")}
            </Button>
            <Button onClick={submitEdit} disabled={correctMutation.isPending}>
              {correctMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              {tr("Tuzatishni saqlash")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
