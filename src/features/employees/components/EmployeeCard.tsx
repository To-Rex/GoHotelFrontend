// Xodimlar sahifasining ko'rinish bo'laklari: surat (kirish holati nuqtasi
// bilan), holat belgilari, «Hisobdan chiqarish» tugmasi va xodim kartasi.
import type { ReactNode } from "react"
import { Building2, CalendarDays, Clock, LogOut, Pencil, Phone, Trash2 } from "lucide-react"
import type { Employee } from "@/types/api"
import { cn } from "@/lib/utils"
import { tr } from "@/i18n"
import { ROLE_LABELS, STATUS_LABELS, riseDelay, statusBadge } from "../lib/labels"
import { signedIn } from "../lib/session"

export const EmployeeAvatar = ({
  employee: e,
  photo,
  large,
}: {
  employee: Employee
  photo?: string
  large?: boolean
}) => {
  const signed = signedIn(e)
  const ring = signed
    ? "ring-2 ring-emerald-400 ring-offset-2 ring-offset-card"
    : "ring-1 ring-border"
  return (
    <span className={cn("relative inline-flex flex-shrink-0", large ? "h-20 w-20" : "h-9 w-9")}>
      {photo ? (
        <img
          src={photo}
          alt=""
          className={cn("h-full w-full rounded-full object-cover transition-shadow duration-500", ring)}
        />
      ) : (
        <span
          className={cn(
            "flex h-full w-full items-center justify-center rounded-full bg-primary-100 font-bold text-primary-700 transition-shadow duration-500",
            large ? "text-xl" : "text-xs",
            ring
          )}
        >
          {`${e.first_name?.[0] ?? ""}${e.last_name?.[0] ?? ""}`.toUpperCase() || "?"}
        </span>
      )}
      {signed && (
        <span
          className={cn(
            "absolute flex rounded-full bg-emerald-500 ring-2 ring-card",
            large ? "bottom-0.5 right-0.5 h-3.5 w-3.5" : "-bottom-0.5 -right-0.5 h-2.5 w-2.5"
          )}
        >
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-75" />
        </span>
      )}
    </span>
  )
}

/** Tizimga kirganmi — rang bilan birga doim so'z ham yoziladi */
export const SessionBadge = ({ employee: e }: { employee: Employee }) => {
  const signed = signedIn(e)
  if (signed === null) return null
  return signed ? (
    <span
      title={tr("Ochiq kirishlar: {{count}} ta", { count: e.active_sessions ?? 0 })}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      {tr("Tizimga kirgan")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500">
      <span className="h-1.5 w-1.5 rounded-full border border-gray-400" />
      {tr("Tizimga kirmagan")}
    </span>
  )
}

export const StatusBadge = ({ status }: { status: string }) => (
  <span
    className={cn(
      "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium",
      statusBadge[status] || statusBadge.ACTIVE
    )}
  >
    {STATUS_LABELS[status] || status}
  </span>
)

/** Doim ko'rinadi; faqat tizimga kirgan xodimda faol. Server holatni
 *  aytmagan bo'lsa (eski server) — avvalgidek bosiladi. */
export const LogoutButton = ({
  employee: e,
  onClick,
  className,
}: {
  employee: Employee
  onClick: () => void
  className?: string
}) => {
  const idle = signedIn(e) === false
  return (
    <button
      type="button"
      disabled={idle}
      onClick={onClick}
      title={idle ? tr("Xodim hozir tizimga kirmagan.") : tr("Hisobdan chiqarish")}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-all duration-300",
        idle
          ? "cursor-not-allowed border-gray-200 bg-gray-50 text-gray-400"
          : "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:shadow-sm active:scale-[0.97]",
        className
      )}
    >
      <LogOut className="h-3.5 w-3.5" />
      <span className="truncate">{tr("Hisobdan chiqarish")}</span>
    </button>
  )
}

const iconButton =
  "inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-500 transition-all active:scale-95"

export const EditIconButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    title={tr("Tahrirlash")}
    aria-label={tr("Tahrirlash")}
    onClick={onClick}
    className={cn(iconButton, "hover:border-primary-200 hover:bg-primary-50 hover:text-primary-700")}
  >
    <Pencil className="h-3.5 w-3.5" />
  </button>
)

export const DeleteIconButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    title={tr("O'chirish")}
    aria-label={tr("O'chirish")}
    onClick={onClick}
    className={cn(iconButton, "hover:border-red-200 hover:bg-red-50 hover:text-red-600")}
  >
    <Trash2 className="h-3.5 w-3.5" />
  </button>
)

const Fact = ({ icon: Icon, children }: { icon: typeof Phone; children: ReactNode }) => (
  <p className="flex items-center gap-2">
    <Icon className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" />
    <span className="truncate">{children}</span>
  </p>
)

export const EmployeeCard = ({
  employee: e,
  index,
  photo,
  branchName,
  isSelf,
  canEdit,
  canDelete,
  onEdit,
  onLogout,
  onDelete,
}: {
  employee: Employee
  index: number
  photo?: string
  branchName?: string
  isSelf: boolean
  canEdit: boolean
  canDelete: boolean
  onEdit: () => void
  onLogout: () => void
  onDelete: () => void
}) => {
  const canKick = canEdit && !isSelf
  const canRemove = canDelete && !isSelf
  return (
    <div
      style={riseDelay(index)}
      className="animate-dash-rise group relative flex flex-col rounded-2xl border bg-white p-4 text-center transition-all duration-300 hover:-translate-y-1 hover:border-primary-200 hover:shadow-lg hover:shadow-primary-500/10"
    >
      <div className="flex min-h-8 items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isSelf && (
            <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-semibold text-primary-700">
              {tr("Siz")}
            </span>
          )}
          {canKick && <EditIconButton onClick={onEdit} />}
          {canRemove && <DeleteIconButton onClick={onDelete} />}
        </div>
        <StatusBadge status={e.status} />
      </div>

      <div className="mx-auto mt-1 transition-transform duration-300 group-hover:scale-105">
        <EmployeeAvatar employee={e} photo={photo} large />
      </div>

      <p className="mt-3 truncate font-bold text-gray-900">
        {e.first_name} {e.last_name}
      </p>
      <p className="truncate text-xs text-gray-400">
        @{e.username} · {ROLE_LABELS[e.user_type] || e.user_type}
      </p>
      <div className="mt-2 flex min-h-[22px] justify-center">
        <SessionBadge employee={e} />
      </div>

      <div className="mt-3 space-y-1.5 border-t border-gray-100 pt-3 text-left text-xs text-gray-500">
        <Fact icon={Phone}>{e.phone || "—"}</Fact>
        <Fact icon={Building2}>{branchName || "—"}</Fact>
        <Fact icon={CalendarDays}>{e.hire_date || "—"}</Fact>
        <Fact icon={Clock}>
          {e.work_start || "09:00"}–{e.work_end || "18:00"} ·{" "}
          {tr("{{count}} soat", { count: e.work_hours_per_day ?? 8 })}
        </Fact>
        {e.user_type === "EMPLOYEE" && e.allow_outside_work_hours === true && (
          <p className="pl-[22px]">
            <span
              title={tr("Ish vaqti nazorati yoqilgan bo'lsa ham bu xodim istalgan vaqtda tizimda ishlay oladi.")}
              className="inline-flex rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700"
            >
              {tr("Ish vaqtidan tashqari ham")}
            </span>
          </p>
        )}
      </div>

      {/* Pastda bitta to'liq kenglikdagi tugma — yozuvi hech qachon kesilmaydi */}
      {canEdit && (
        <div className="mt-auto pt-3.5">
          {canKick ? (
            <LogoutButton employee={e} onClick={onLogout} className="w-full" />
          ) : (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-600 transition-all hover:border-primary-200 hover:bg-primary-50 hover:text-primary-700 active:scale-[0.97]"
            >
              <Pencil className="h-3.5 w-3.5" />
              {tr("Tahrirlash")}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
