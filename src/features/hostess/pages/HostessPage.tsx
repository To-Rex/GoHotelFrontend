import { useEffect, useState, type ReactNode } from "react"
import {
  CircleAlert,
  CircleCheck,
  DoorClosed,
  DoorOpen,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { tr } from "@/i18n"
import { cn } from "@/lib/utils"

import {
  useHostessAction,
  useHostessBoard,
  type HostessAction,
  type HostessStay,
} from "../api/hostess"
import {
  actionErrorText,
  checkoutText,
  cleaningText,
  roomStatusText,
  searchRows,
  stayPeriod,
} from "../lib/board"

/* Hostes sahifasi.

   Uch ro'yxat — uch tasdiq: mijoz kirdi, mijoz chiqdi, xona tozalandi.
   Narx, to'lov va bron tahriri bu yerda YO'Q (server ham bermaydi). Qaysi
   ustun ko'rinishini server hal qiladi (`can`) — xodimga uchta ruxsatdan
   faqat bittasi berilgan bo'lishi mumkin. */

interface Pending {
  action: HostessAction
  id: string
  room: string
  guest?: string | null
  /** Chiqishda: to'lanmagan hisob bor */
  debt?: boolean
}

interface Notice {
  tone: "ok" | "warn" | "error"
  text: string
}

const CONFIRM: Record<HostessAction, { title: (room: string) => string; body: string }> = {
  arrived: {
    title: (room) => tr("{{room}}-xona: mijoz kirdimi?", { room }),
    body: tr("Tasdiqlasangiz, mehmon joylashgan va xona band deb belgilanadi."),
  },
  departed: {
    title: (room) => tr("{{room}}-xona: mijoz chiqdimi?", { room }),
    body: tr("Tasdiqlasangiz, xona tozalashga o'tadi va farroshga vazifa boradi."),
  },
  cleaned: {
    title: (room) => tr("{{room}}-xona: tozalandimi?", { room }),
    body: tr("Tasdiqlasangiz, tozalash vazifasi yakunlanadi va xona bo'shaydi."),
  },
}

const DONE: Record<HostessAction, (room: string) => string> = {
  arrived: (room) => tr("{{room}}-xona: mijoz kirgani tasdiqlandi.", { room }),
  departed: (room) => tr("{{room}}-xona: mijoz chiqqani tasdiqlandi, xona tozalashga o'tdi.", { room }),
  cleaned: (room) => tr("{{room}}-xona: tozalangani tasdiqlandi.", { room }),
}

const NOTICE_STYLES: Record<Notice["tone"], { box: string; icon: LucideIcon }> = {
  ok: { box: "border-emerald-200 bg-emerald-50 text-emerald-800", icon: CircleCheck },
  warn: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: TriangleAlert },
  error: { box: "border-red-200 bg-red-50 text-red-800", icon: CircleAlert },
}

const GRID: Record<number, string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3" }

function Column({
  icon: Icon,
  accent,
  title,
  hint,
  count,
  empty,
  children,
}: {
  icon: LucideIcon
  accent: string
  title: string
  hint: string
  count: number
  empty: string
  children: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-gray-50/60">
      <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", accent)}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-gray-900">{title}</h2>
          <p className="truncate text-xs text-gray-500">{hint}</p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-sm font-semibold text-gray-700 ring-1 ring-gray-200">
          {count}
        </span>
      </header>
      <div className="space-y-2 p-3">
        {count === 0 ? (
          <p className="px-2 py-8 text-center text-sm text-gray-400">{empty}</p>
        ) : (
          children
        )}
      </div>
    </section>
  )
}

function Row({
  room,
  title,
  lines,
  action,
}: {
  room: string
  title: ReactNode
  lines: ReactNode
  action: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-3">
      <span className="flex h-12 min-w-12 shrink-0 items-center justify-center rounded-lg bg-gray-900 px-2 text-base font-bold text-white">
        {room}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-gray-900">{title}</p>
        <div className="mt-0.5 space-y-0.5 text-xs text-gray-500">{lines}</div>
      </div>
      <div className="ml-auto shrink-0">{action}</div>
    </div>
  )
}

const guestTitle = (stay: HostessStay) => stay.guest_name || tr("Mehmon ismi kiritilmagan")

const stayLine = (stay: HostessStay) => (
  <p className="flex flex-wrap items-center gap-x-2">
    <span className="inline-flex items-center gap-1">
      <Users className="h-3 w-3" />
      {stay.guests}
    </span>
    <span>{stayPeriod(stay)}</span>
  </p>
)

export const HostessPage = () => {
  const { data: board, isLoading, isFetching, isError, error, refetch } = useHostessBoard()
  const mutation = useHostessAction()
  const [query, setQuery] = useState("")
  const [pending, setPending] = useState<Pending | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  // Xabar o'zi yo'qoladi — keyingi tasdiq uchun joy bo'shaydi
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 8000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const confirm = () => {
    if (!pending) return
    const { action, id, room } = pending
    mutation.mutate(
      { action, id },
      {
        onSuccess: (result) =>
          setNotice(
            result.has_debt
              ? {
                  tone: "warn",
                  text:
                    DONE[action](room) +
                    " " +
                    tr("Mehmonning to'lanmagan hisobi bor — qabulxonaga xabar berildi."),
                }
              : { tone: "ok", text: DONE[action](room) }
          ),
        onError: (e) => setNotice({ tone: "error", text: actionErrorText(e) }),
        onSettled: () => setPending(null),
      }
    )
  }

  const arrivals = searchRows(board?.arrivals ?? [], query)
  const inHouse = searchRows(board?.in_house ?? [], query)
  const cleaning = searchRows(board?.cleaning ?? [], query)
  const columns = board ? Object.values(board.can).filter(Boolean).length : 0
  const emptyText = (fallback: string) => (query.trim() ? tr("Hech narsa topilmadi") : fallback)

  const NoticeIcon = notice ? NOTICE_STYLES[notice.tone].icon : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tr("Hostes")}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {tr("Mijoz kirgani, chiqqani va xona tozalanganini tasdiqlash")}
            {isFetching && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin text-gray-400" />}
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              className="pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("Xona raqami yoki mehmon ismi")}
              aria-label={tr("Xona raqami yoki mehmon ismi")}
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={() => refetch()}
            disabled={isFetching}
            title={tr("Yangilash")}
            aria-label={tr("Yangilash")}
          >
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      {notice && NoticeIcon && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-start gap-2 rounded-xl border px-4 py-3 text-sm",
            NOTICE_STYLES[notice.tone].box
          )}
        >
          <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-64 rounded-2xl" />
          ))}
        </div>
      ) : isError || !board ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-8 text-center">
          <p className="text-sm text-red-800">{actionErrorText(error)}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => refetch()}>
            {tr("Yangilash")}
          </Button>
        </div>
      ) : (
        <div className={cn("grid grid-cols-1 items-start gap-4", GRID[columns])}>
          {board.can.check_in && (
            <Column
              icon={DoorOpen}
              accent="bg-indigo-50 text-indigo-600"
              title={tr("Kelishi kutilmoqda")}
              hint={tr("Mehmon kelganda tasdiqlang")}
              count={arrivals.length}
              empty={emptyText(tr("Hozir kutilayotgan mehmon yo'q"))}
            >
              {arrivals.map((a) => (
                <Row
                  key={a.reservation_id}
                  room={a.room_number}
                  title={guestTitle(a)}
                  lines={
                    <>
                      {stayLine(a)}
                      {!a.ready && (
                        <p className="font-medium text-amber-700">
                          {tr("Xona tayyor emas: {{v}}", { v: roomStatusText(a.room_status) })}
                        </p>
                      )}
                    </>
                  }
                  action={
                    <Button
                      size="sm"
                      disabled={!a.ready}
                      onClick={() =>
                        setPending({
                          action: "arrived",
                          id: a.reservation_id,
                          room: a.room_number,
                          guest: a.guest_name,
                        })
                      }
                    >
                      {tr("Mijoz kirdi")}
                    </Button>
                  }
                />
              ))}
            </Column>
          )}

          {board.can.check_out && (
            <Column
              icon={DoorClosed}
              accent="bg-violet-50 text-violet-600"
              title={tr("Mehmonxonada")}
              hint={tr("Mehmon ketganda tasdiqlang")}
              count={inHouse.length}
              empty={emptyText(tr("Hozir mehmonxonada mehmon yo'q"))}
            >
              {inHouse.map((g) => (
                <Row
                  key={g.reservation_id}
                  room={g.room_number}
                  title={guestTitle(g)}
                  lines={
                    <>
                      {stayLine(g)}
                      <p className={cn(g.is_overdue && "font-medium text-red-600")}>
                        {checkoutText(g)}
                      </p>
                      {g.has_debt && (
                        <p className="font-medium text-amber-700">
                          {tr("To'lanmagan hisob bor — qabulxonaga yo'naltiring")}
                        </p>
                      )}
                    </>
                  }
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPending({
                          action: "departed",
                          id: g.reservation_id,
                          room: g.room_number,
                          guest: g.guest_name,
                          debt: g.has_debt,
                        })
                      }
                    >
                      {tr("Mijoz chiqdi")}
                    </Button>
                  }
                />
              ))}
            </Column>
          )}

          {board.can.room_clean && (
            <Column
              icon={Sparkles}
              accent="bg-sky-50 text-sky-600"
              title={tr("Tozalanmoqda")}
              hint={tr("Xona tayyor bo'lganda tasdiqlang")}
              count={cleaning.length}
              empty={emptyText(tr("Tozalanayotgan xona yo'q"))}
            >
              {cleaning.map((c) => (
                <Row
                  key={c.room_id}
                  room={c.room_number}
                  title={tr("{{room}}-xona", { room: c.room_number })}
                  lines={<p>{cleaningText(c)}</p>}
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPending({ action: "cleaned", id: c.room_id, room: c.room_number })
                      }
                    >
                      {tr("Xona tozalandi")}
                    </Button>
                  }
                />
              ))}
            </Column>
          )}
        </div>
      )}

      <Dialog open={!!pending} onOpenChange={(open) => !open && !mutation.isPending && setPending(null)}>
        {pending && (
          <DialogContent className="sm:max-w-[440px]">
            <DialogHeader>
              <DialogTitle>{CONFIRM[pending.action].title(pending.room)}</DialogTitle>
              <DialogDescription>{CONFIRM[pending.action].body}</DialogDescription>
            </DialogHeader>
            {pending.guest && (
              <p className="text-sm text-gray-700">
                {tr("Mehmon: {{v}}", { v: pending.guest })}
              </p>
            )}
            {pending.debt && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                {tr("Mehmonning to'lanmagan hisobi bor. Iloji bo'lsa, avval uni qabulxonaga yo'naltiring. Tasdiqlasangiz, qabulxonaga darhol xabar boradi.")}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setPending(null)} disabled={mutation.isPending}>
                {tr("Bekor qilish")}
              </Button>
              <Button onClick={confirm} disabled={mutation.isPending}>
                {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {tr("Tasdiqlash")}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
