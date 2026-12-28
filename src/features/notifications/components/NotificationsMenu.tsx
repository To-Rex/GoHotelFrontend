import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Bell, BellRing, CheckCheck, X } from "lucide-react"

import { useAuthStore } from "@/store/auth"
import { cn } from "@/lib/utils"
import { tr } from "@/i18n"
import { HOSTESS_BOARD_KEY } from "@/features/hostess/api/hostess"
import {
  useMarkNotificationsRead,
  useNotifications,
  type StaffNotification,
} from "../api/notifications"
import { freshNotifications, notificationLink } from "../lib/notifications"

/**
 * Bildirishnomalar — navbardagi qo'ng'iroq.
 *
 * Telefonga push bo'lib ketadigan xabarlar (xona tozalandi, yangi shikoyat,
 * kassa tasdiqlandi ...) saytda ham ko'rinadi: o'qilmaganlar soni, ro'yxat
 * va sayt ochiq turganda kelgan yangi xabar uchun qalqib chiquvchi karta.
 *
 * Xabari hech bo'lmagan xodimda tugma chizilmaydi — navbarda joy egallamaydi.
 * Karta yopilmaguncha turadi: xodim joyida bo'lmasa ham xabar o'tib ketmaydi.
 */

function timeAgo(iso: string | null): string {
  if (!iso) return ""
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))
  if (minutes < 1) return tr("hozirgina")
  if (minutes < 60) return tr("{{minutes}} daq. oldin", { minutes })
  if (minutes < 1440) return tr("{{hours}} soat oldin", { hours: Math.floor(minutes / 60) })
  return tr("{{days}} kun oldin", { days: Math.floor(minutes / 1440) })
}

export function NotificationsMenu() {
  const user = useAuthStore((s) => s.user)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const scope = `${user?.id}:${user?.hotel_id}:${user?.branch_id}`
  const { data } = useNotifications(scope, !!user?.hotel_id)
  const markRead = useMarkNotificationsRead()
  const [open, setOpen] = useState(false)
  const [popped, setPopped] = useState<string[]>([])
  const menuRef = useRef<HTMLDivElement | null>(null)
  const seenRef = useRef<{ scope: string; ids: Set<string> } | null>(null)

  const items = data ?? []
  const unread = items.filter((n) => !n.is_read).length

  useEffect(() => {
    if (!data) return
    const seen = seenRef.current?.scope === scope ? seenRef.current.ids : null
    const fresh = freshNotifications(seen, data)
    seenRef.current = { scope, ids: new Set(data.map((n) => n.id)) }
    if (!fresh.length) return
    // Hostes ro'yxati xabar bilan bir vaqtda yangilansin (o'zi 30 soniyada yangilanadi)
    if (fresh.some((n) => n.entity_type === "room_cleaned")) {
      queryClient.invalidateQueries({ queryKey: HOSTESS_BOARD_KEY })
    }
    if (!open) setPopped((ids) => [...fresh.map((n) => n.id), ...ids].slice(0, 3))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  if (!items.length) return null

  const openItem = (n: StaffNotification) => {
    if (!n.is_read) markRead.mutate(n.id)
    setPopped((ids) => ids.filter((id) => id !== n.id))
    const link = notificationLink(n)
    setOpen(!link)
    if (link) navigate(link)
  }

  // Boshqa joyda (telefonda yoki ro'yxatda) o'qilgan xabar kartasi o'zi yo'qoladi
  const cards = open ? [] : items.filter((n) => !n.is_read && popped.includes(n.id))

  return (
    <div className="relative" ref={menuRef}>
      {cards.length > 0 &&
        createPortal(
          <div className="pointer-events-none fixed left-1/2 top-[4.5rem] z-[60] flex w-[min(92vw,24rem)] -translate-x-1/2 flex-col gap-2">
            {cards.map((n) => (
              <div
                key={n.id}
                role="status"
                aria-live="polite"
                className="pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-primary/30 bg-background p-3 shadow-2xl animate-in fade-in-0 slide-in-from-top-2 duration-300"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <BellRing className="h-4 w-4" />
                </span>
                <button type="button" onClick={() => openItem(n)} className="min-w-0 flex-1 text-left">
                  <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                    {n.title}
                  </p>
                  {n.message && (
                    <p className="mt-0.5 text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                      {n.message}
                    </p>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPopped((ids) => ids.filter((id) => id !== n.id))}
                  title={tr("Yopish")}
                  aria-label={tr("Yopish")}
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>,
          document.body
        )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
          open
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
        title={tr("Bildirishnomalar")}
        aria-label={tr("Bildirishnomalar")}
        aria-expanded={open}
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unread}
          </span>
        )}
      </button>

      {open && (
        // Ekranga bog'langan (tugmaga emas): tor ekranda navbarning o'ng tomoni
        // ko'rinmay qoladi, oyna esa baribir to'liq sig'ishi kerak
        <div className="fixed right-3 top-[4.25rem] z-50 w-[26rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border bg-background shadow-lg">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Bell className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">{tr("Bildirishnomalar")}</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markRead.mutate(undefined)}
                className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/10"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {tr("Hammasi o'qildi")}
              </button>
            )}
          </div>
          <div className="max-h-[min(30rem,calc(100dvh-9rem))] overflow-y-auto">
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => openItem(n)}
                className={cn(
                  "flex w-full items-start gap-2.5 border-b border-border px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60",
                  !n.is_read && "bg-primary/5"
                )}
              >
                <span
                  className={cn(
                    "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                    n.is_read ? "bg-transparent" : "bg-red-600"
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-sm [overflow-wrap:anywhere]",
                      n.is_read ? "font-medium text-muted-foreground" : "font-semibold text-foreground"
                    )}
                  >
                    {n.title}
                  </span>
                  {n.message && (
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                      {n.message}
                    </span>
                  )}
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {timeAgo(n.timestamp)}
                    {!n.is_read && <span className="sr-only"> · {tr("O'qilmagan")}</span>}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
