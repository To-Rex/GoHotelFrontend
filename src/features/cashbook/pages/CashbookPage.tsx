import { useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { format } from "date-fns"
import { ArrowLeft, ArrowLeftRight, BookOpenText } from "lucide-react"

import { DateRangePicker } from "@/components/ui/date-range-picker"
import { buildDatePresets, isRangeInverted, resolveDateRange } from "@/lib/datePresets"
import { EXPORT_PERMISSIONS } from "@/lib/excelExport"
import { usePermissions } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { tr } from "@/i18n"
import { FlowTab } from "../components/FlowTab"
import { JournalTab } from "../components/JournalTab"

/* Moliya → Kirim-chiqim. Ikki bo'lim bitta davr bilan ishlaydi:
   "Kirim-chiqim" — yozuvlar jurnali (kiritish shu yerda), "Kassa pul
   aylanmasi" — qoldiqlar hisoboti. Bo'lim manzilda saqlanadi (?tab=flow),
   shunda havola va "orqaga" tugmasi kutilgandek ishlaydi. */

const TABS = [
  { key: "journal", label: tr("Kirim-chiqim"), icon: BookOpenText },
  { key: "flow", label: tr("Kassa pul aylanmasi"), icon: ArrowLeftRight },
] as const

export const CashbookPage = () => {
  const { can } = usePermissions()
  const canExport = can(...EXPORT_PERMISSIONS)

  const [params, setParams] = useSearchParams()
  const tab = params.get("tab") === "flow" ? "flow" : "journal"

  const todayStr = format(new Date(), "yyyy-MM-dd")
  // Standart davr — shu oy: qoldiq va aylanma bir kunda kam narsa aytadi
  const [presetKey, setPresetKey] = useState<string | null>("month")
  const [custom, setCustom] = useState({ from: todayStr, to: todayStr })
  // "Barcha davr" yo'q: pul aylanmasi aniq oraliq talab qiladi
  const presets = useMemo(
    () => buildDatePresets(new Date(todayStr), { withYesterday: true }).filter((p) => p.key !== "all"),
    [todayStr]
  )
  const { from: dateFrom, to: dateTo } = resolveDateRange(presets, presetKey, custom)

  const selectPreset = (p: { key: string; from: string; to: string }) => {
    setPresetKey(p.key)
    setCustom({ from: p.from, to: p.to })
  }
  const editRange = (next: { from: string; to: string }) => {
    setCustom(next)
    setPresetKey(null)
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to="/finance" className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-primary-700">
          <ArrowLeft className="h-3.5 w-3.5" />
          {tr("Moliya")}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{tr("Kirim-chiqim")}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {tr("Kirim va chiqimlar hamda kassa pul aylanmasi. Naqd kirim smena kassasiga qo'shiladi, naqd chiqim undan ayiriladi.")}
        </p>
      </div>

      {/* Bo'limlar */}
      <div className="flex gap-1 border-b" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setParams(t.key === "flow" ? { tab: "flow" } : {}, { replace: true })}
            className={cn(
              "-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
              tab === t.key
                ? "border-primary-600 text-primary-700"
                : "border-transparent text-gray-500 hover:text-gray-800"
            )}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* Davr — ikkala bo'lim uchun bitta */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => selectPreset(p)}
              aria-pressed={presetKey === p.key}
              className={cn(
                "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                presetKey === p.key
                  ? "border-primary-600 bg-primary-50 text-primary-700"
                  : "border-gray-200 text-gray-600 hover:bg-gray-50"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <DateRangePicker
          value={{ from: dateFrom, to: dateTo }}
          onChange={editRange}
          presets={presets}
          presetKey={presetKey}
          onPreset={selectPreset}
        />
      </div>

      {isRangeInverted(dateFrom, dateTo) ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          {tr("Boshlanish sanasi tugash sanasidan keyin turibdi — shuning uchun ro'yxat bo'sh. Sanalarni almashtirib ko'ring.")}
        </p>
      ) : tab === "flow" ? (
        <FlowTab dateFrom={dateFrom} dateTo={dateTo} todayStr={todayStr} canExport={canExport} />
      ) : (
        <JournalTab dateFrom={dateFrom} dateTo={dateTo} todayStr={todayStr} canExport={canExport} />
      )}
    </div>
  )
}
