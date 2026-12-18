import { Skeleton } from "@/components/ui/skeleton"
import { apiErrorMessage } from "@/lib/apiError"
import { formatHotelMoment } from "@/lib/hotelTime"
import { cn } from "@/lib/utils"
import { tr } from "@/i18n"
import { statsUnavailable, useStaffReport } from "../api/financeStats"
import { presenceSplit, staffReceived, workedLabel } from "../lib/financeStats"
import { StatsBlock } from "./StatsBits"

/* Moliya → To'lovlar: xodimlar hisoboti — kim necha soat ishlagan, qancha
   pul qabul qilgan va qancha chiqim qilgan (tanlangan davr).

   Ish vaqti smenalardan (Smenalar sahifasi) olinadi: sessiyaning davrga
   tushgan qismi. Pul yozuvni kiritgan xodimga yoziladi; sana ta'rifi
   "Umumiy" bo'limi bilan bir xil. Hisob serverda
   (`finance_summary_service.by_staff`).

   Online/offline: ishlagan vaqtning xodim dasturda faol bo'lgan va bo'lmagan
   qismi (signal — lib/presence.ts; faollik hisobi boshlanmasdan oldingi
   smena vaqti "hisobsiz"). */

const fmt = (n: number) => Math.round(Number(n || 0)).toLocaleString()
const money = (n: number) => (n ? fmt(n) : "—")

const th = "px-3 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-gray-400"
const td = "px-3 py-2 text-right align-top tabular-nums"
const sub = "block text-[11px] font-normal text-gray-400"

const duration = (minutes: number) => (minutes ? workedLabel(minutes) : tr("{{m}} daq", { m: 0 }))

/** Ishlagan vaqt ostida: online ulushi chizig'i va "online · offline · hisobsiz". */
function PresenceLine({ row }: { row: Parameters<typeof presenceSplit>[0] }) {
  const { online, offline, untracked } = presenceSplit(row)
  if (!online && !offline) return null
  const percent = Math.round((online / (online + offline)) * 100)
  return (
    <>
      {!!row.worked_minutes && (
        <span
          role="img"
          aria-label={tr("Online ulushi {{percent}}%", { percent })}
          title={tr("Online ulushi {{percent}}%", { percent })}
          className="ml-auto mt-1 block h-1.5 w-24 overflow-hidden rounded-full bg-gray-200"
        >
          <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
        </span>
      )}
      <span className={sub}>
        {[
          tr("online {{time}}", { time: duration(online) }),
          !!row.worked_minutes && tr("offline {{time}}", { time: duration(offline) }),
          untracked > 0 && tr("hisobsiz {{time}}", { time: duration(untracked) }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </>
  )
}

export function StaffReportPanel({ dateFrom, dateTo }: { dateFrom?: string; dateTo?: string }) {
  const { data, isLoading, isError, error, isFetching } = useStaffReport(dateFrom, dateTo)
  // Eski server yoki ruxsat yo'q — bo'lim ko'rinmaydi, sahifa avvalgidek
  if (isError && statsUnavailable(error)) return null

  // Eng ko'p pul qabul qilgan birinchi; teng bo'lsa — ko'proq ishlagan
  const items = [...(data?.items ?? [])].sort(
    (a, b) => staffReceived(b) - staffReceived(a) || Number(b.worked_minutes || 0) - Number(a.worked_minutes || 0)
  )
  const total = data?.total

  return (
    <StatsBlock id="staff-report" title={tr("Xodimlar hisoboti: ish vaqti va pul")} busy={isFetching && !isLoading}>
      {isLoading ? (
        <Skeleton className="h-28 w-full rounded-lg" />
      ) : isError || !total ? (
        <p className="py-4 text-center text-sm text-red-600">{apiErrorMessage(error)}</p>
      ) : items.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-400">
          {tr("Tanlangan davrda xodimlar smena ochmagan va pul harakati bo'lmagan")}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b bg-gray-50/60">
                  <th className={cn(th, "text-left")}>{tr("Xodim")}</th>
                  <th className={th}>{tr("Ishlagan vaqt")}</th>
                  <th className={th}>{tr("Bron to'lovlari")}</th>
                  <th className={th}>{tr("Do'kon")}</th>
                  <th className={th}>{tr("Boshqa kirim")}</th>
                  <th className={th}>{tr("Jami qabul qildi")}</th>
                  <th className={th}>{tr("Chiqim")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.user_id ?? "unknown"} className="border-b last:border-0">
                    <td className="px-3 py-2 align-top font-medium text-gray-900">
                      {r.name || tr("Noma'lum")}
                      {r.online_now ? (
                        <span className={cn(sub, "whitespace-nowrap font-medium text-emerald-600")}>● {tr("hozir online")}</span>
                      ) : (
                        !!r.last_seen_at && (
                          <span className={cn(sub, "whitespace-nowrap")}>
                            {tr("oxirgi faollik: {{time}}", { time: formatHotelMoment(r.last_seen_at) })}
                          </span>
                        )
                      )}
                    </td>
                    <td className={cn(td, "text-gray-900")}>
                      {workedLabel(r.worked_minutes)}
                      {!!r.session_count && <span className={sub}>{tr("{{count}} ta smena", { count: r.session_count })}</span>}
                      <PresenceLine row={r} />
                    </td>
                    <td className={cn(td, "text-emerald-700")}>
                      {money(r.income)}
                      {r.payment_count > 0 && (
                        <span className={sub}>
                          {tr("{{count}} ta", { count: r.payment_count })}
                          {r.refunds > 0 && ` · ${tr("qaytarim −{{amount}}", { amount: fmt(r.refunds) })}`}
                        </span>
                      )}
                    </td>
                    <td className={cn(td, "text-emerald-700")}>{money(r.shop)}</td>
                    <td className={cn(td, "text-emerald-700")}>{money(Number(r.other_income || 0))}</td>
                    <td className={cn(td, "font-semibold text-emerald-700")}>{money(staffReceived(r))}</td>
                    <td className={cn(td, "text-red-600")}>
                      {money(r.expense)}
                      {r.expense_count > 0 && <span className={sub}>{tr("{{count}} ta", { count: r.expense_count })}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
              {items.length > 1 && (
                <tfoot>
                  <tr className="bg-gray-50/60 font-semibold">
                    <td className="px-3 py-2 text-gray-900">{tr("Jami")}</td>
                    <td className={cn(td, "text-gray-900")}>
                      {workedLabel(total.worked_minutes)}
                      <PresenceLine row={total} />
                    </td>
                    <td className={cn(td, "text-emerald-700")}>{fmt(total.income)}</td>
                    <td className={cn(td, "text-emerald-700")}>{fmt(total.shop)}</td>
                    <td className={cn(td, "text-emerald-700")}>{fmt(Number(total.other_income || 0))}</td>
                    <td className={cn(td, "text-emerald-700")}>{fmt(staffReceived(total))}</td>
                    <td className={cn(td, "text-red-600")}>{fmt(total.expense)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <p className="text-[11px] leading-relaxed text-gray-400">
            {tr("Ish vaqti — xodim ochgan smenalarning tanlangan davrga tushgan qismi (ochiq smena hozirgacha sanaladi); smena ochmagan xodimda vaqt ko'rsatilmaydi. Pul — yozuvni kiritgan xodim bo'yicha, qaytarimlar ayirilgan.")}{" "}
            {tr("Online — xodim dasturda so'nggi 5 daqiqa ichida harakat qilgan vaqt (veb-panelda sichqoncha yoki klaviatura, mobil ilovada ilova ochiq turgani); offline — smena ochiq, lekin dasturda harakat bo'lmagan vaqt. Faollik hisobi boshlanmasdan oldingi smena vaqti «hisobsiz» ko'rsatiladi.")}
          </p>
        </>
      )}
    </StatsBlock>
  )
}
