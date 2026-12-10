import { useEffect, useState } from "react"
import { Loader2, Scale, Settings2, TrendingUp } from "lucide-react"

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
import { Label } from "@/components/ui/label"
import type { ExpenseCategory } from "@/features/expenses/api/expenseCategories"
import { formatAmountInput, visualOf } from "@/features/expenses/lib/categoryStyle"
import { apiErrorMessage } from "@/lib/apiError"
import { PAYMENT_METHODS } from "@/lib/paymentMethods"
import { cn } from "@/lib/utils"
import { tr } from "@/i18n"
import { useCreateIncome, type IncomeKind } from "../api/cashbook"

/* Kirim kiritish oynasi — ikki rejim:

   INCOME  — kirim: nomi, summa, toifa, to'lov turi, sana. Naqd kirim shu
             xodimning ochiq smena kassasiga qo'shiladi.
   OPENING — qoldiqni belgilash: "shu kun BOSHIDA shu to'lov turida shuncha
             pul bor edi". Pul harakati emas — pul aylanmasi qoldiqni shu
             yozuvdan boshlab sanaydi. Summa 0 bo'lishi mumkin.

   Enter bilan yuborilmaydi (tasodifiy takroriy bosish pul yozuvini ikki
   marta yaratmasin) — faqat tugma. */

/** Raqamlar; bo'sh — null. 0 — to'g'ri qiymat (faqat qoldiq belgilashda). */
const parseAmount = (raw: string): number | null => {
  const digits = String(raw ?? "").replace(/\D/g, "")
  if (!digits) return null
  const n = Number(digits)
  return Number.isFinite(n) ? n : null
}

export function IncomeFormDialog({
  open,
  onClose,
  kind,
  categories,
  canManageCategories = false,
  onManageCategories,
  todayStr,
  defaultMethod = "CASH",
}: {
  open: boolean
  onClose: () => void
  kind: IncomeKind
  /** Faol kirim toifalari (ro'yxat tartibida) */
  categories: readonly ExpenseCategory[]
  canManageCategories?: boolean
  onManageCategories?: () => void
  todayStr: string
  /** Qoldiq belgilashda ochiladigan to'lov turi (tanlangan filtr) */
  defaultMethod?: string
}) {
  const create = useCreateIncome()
  const mark = kind === "OPENING"

  const [title, setTitle] = useState("")
  const [amount, setAmount] = useState("")
  const [category, setCategory] = useState("")
  const [method, setMethod] = useState("CASH")
  const [date, setDate] = useState(todayStr)
  const [notes, setNotes] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setTitle("")
    setAmount("")
    setCategory("")
    setMethod(PAYMENT_METHODS.some((m) => m.value === defaultMethod) ? defaultMethod : "CASH")
    setDate(todayStr)
    setNotes("")
    setError(null)
  }, [open, todayStr, defaultMethod, kind])

  const value = parseAmount(amount)
  const valid =
    value !== null && !!date && (mark ? value >= 0 : value > 0 && title.trim().length > 0)
  const saving = create.isPending

  const save = async () => {
    if (!valid || value === null || saving) return
    setError(null)
    try {
      await create.mutateAsync({
        kind,
        title: mark ? undefined : title.trim(),
        amount: value,
        category: mark ? undefined : category || undefined,
        payment_method: method,
        income_date: date,
        notes: notes.trim() || undefined,
      })
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err))
    }
  }

  const Icon = mark ? Scale : TrendingUp

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[520px]">
        <DialogHeader className="min-w-0 border-b border-gray-100 px-5 pt-5 pb-4 text-left">
          <DialogTitle className="flex items-center gap-2.5">
            <span
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-lg",
                mark ? "bg-amber-50 text-amber-600" : "bg-emerald-50 text-emerald-600"
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
            {mark ? tr("Qoldiqni belgilash") : tr("Yangi kirim")}
          </DialogTitle>
          <DialogDescription className="text-xs text-gray-500">
            {mark
              ? tr("Tanlangan kun boshida shu to'lov turida haqiqatda qancha pul borligini kiriting. Pul aylanmasi qoldiqni shu yozuvdan boshlab hisoblaydi; bu kirim ham, chiqim ham emas va smena kassasiga ta'sir qilmaydi.")
              : tr("Bron to'lovi va do'kon savdosidan tashqari kelgan pul. Naqd kirim sizning ochiq smena kassangizga qo'shiladi.")}
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-4 px-5 py-4">
          {!mark && (
            <div className="space-y-1.5">
              <Label htmlFor="income-title">{tr("Kirim nomi")}</Label>
              <Input
                id="income-title"
                value={title}
                maxLength={255}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={tr("Masalan: zal ijarasi")}
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="income-amount">{mark ? tr("Qoldiq summasi") : tr("Summa")}</Label>
              <div className="relative">
                <Input
                  id="income-amount"
                  inputMode="numeric"
                  autoComplete="off"
                  className="pr-14 text-base font-semibold tabular-nums"
                  value={amount}
                  onChange={(e) => setAmount(formatAmountInput(e.target.value))}
                  placeholder="0"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">
                  {tr("So'm")}
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="income-date">{mark ? tr("Qaysi kun boshida") : tr("Sana")}</Label>
              <Input
                id="income-date"
                type="date"
                value={date}
                max={mark ? undefined : todayStr}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{tr("To'lov turi")}</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMethod(m.value)}
                  aria-pressed={method === m.value}
                  className={cn(
                    "rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                    method === m.value
                      ? "border-primary-500 bg-primary-50 text-primary-700"
                      : "border-gray-200 text-gray-600 hover:bg-gray-50"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {!mark && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>{tr("Toifa")}</Label>
                {canManageCategories && onManageCategories && (
                  <button
                    type="button"
                    onClick={onManageCategories}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    {tr("Toifalarni sozlash")}
                  </button>
                )}
              </div>
              {categories.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((c) => {
                    const { Icon: CategoryIcon, color } = visualOf(c)
                    const active = category === c.name
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategory(active ? "" : c.name)}
                        aria-pressed={active}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-[box-shadow,opacity]",
                          color.chip,
                          active ? "ring-2 ring-gray-900/30 ring-offset-1" : "opacity-80 hover:opacity-100"
                        )}
                      >
                        <CategoryIcon className="h-3.5 w-3.5" aria-hidden />
                        {tr(c.name)}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <Input
                  value={category}
                  maxLength={50}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={tr("Toifa (ixtiyoriy)")}
                />
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="income-notes">{tr("Izoh")}</Label>
            <Input
              id="income-notes"
              value={notes}
              maxLength={500}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tr("Ixtiyoriy")}
            />
          </div>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
          )}
        </div>

        <DialogFooter className="min-w-0 gap-2 border-t border-gray-100 bg-gray-50/60 px-5 py-3.5">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {tr("Bekor qilish")}
          </Button>
          <Button onClick={save} disabled={!valid || saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {mark ? tr("Qoldiqni saqlash") : tr("Kirimni saqlash")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
