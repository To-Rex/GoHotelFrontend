import { useState, type FormEvent, type KeyboardEvent } from "react"
import axios from "axios"
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiErrorMessage } from "@/lib/apiError"
import { tr } from "@/i18n"
import { useChangePassword } from "../api/password"
import { PASSWORD_MIN_LENGTH, passwordFormError, passwordServerError } from "../lib/password"

/* Parolni o'zgartirish — har bir xodim o'zi, joriy parolini bilgan holda.
   Shu qurilma ishlashda davom etadi; boshqa qurilmalardagi kirishlarni
   server yopadi (u yerda yangi parol bilan qayta kiriladi). */
export function ChangePasswordCard() {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [repeat, setRepeat] = useState("")
  const [show, setShow] = useState(false)
  const [capsOn, setCapsOn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const change = useChangePassword()

  const close = () => {
    setOpen(false)
    setCurrent("")
    setNext("")
    setRepeat("")
    setShow(false)
    setCapsOn(false)
    setError(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = passwordFormError(current, next, repeat)
    if (problem) return setError(problem)
    setError(null)
    try {
      const others = await change.mutateAsync({ current_password: current, new_password: next })
      close()
      setDone(
        others > 0
          ? tr("Parol o'zgartirildi. Boshqa qurilmalardagi kirishlar yopildi — u yerda yangi parol bilan kirasiz.")
          : tr("Parol o'zgartirildi.")
      )
    } catch (err) {
      const code = axios.isAxiosError(err) ? err.response?.data?.error_code : undefined
      setError(passwordServerError(code) ?? apiErrorMessage(err))
    }
  }

  const caps = (e: KeyboardEvent) => setCapsOn(e.getModifierState?.("CapsLock") ?? false)

  const fields = [
    { id: "password-current", label: tr("Joriy parol"), value: current, set: setCurrent, auto: "current-password" },
    { id: "password-new", label: tr("Yangi parol"), value: next, set: setNext, auto: "new-password" },
    { id: "password-repeat", label: tr("Yangi parolni takrorlang"), value: repeat, set: setRepeat, auto: "new-password" },
  ]

  return (
    <div className="overflow-hidden rounded-2xl border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-gray-50/70 px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <KeyRound className="h-4 w-4 text-orange-600" />
            {tr("Parol")}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-gray-500">
            {tr("Kirish parolingizni o'zingiz almashtirasiz. O'zgartirilgach, boshqa qurilmalardagi kirishlar yopiladi.")}
          </p>
        </div>
        {!open && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDone(null)
              setOpen(true)
            }}
          >
            {tr("Parolni o'zgartirish")}
          </Button>
        )}
      </div>

      {done && (
        <p role="status" className="flex items-start gap-2 px-4 py-3 text-sm font-medium text-emerald-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          {done}
        </p>
      )}

      {open && (
        <form onSubmit={submit} className="space-y-3 p-4" noValidate>
          <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(210px,1fr))]">
            {fields.map((f, index) => (
              <div key={f.id} className="space-y-1.5">
                <label htmlFor={f.id} className="text-xs font-medium text-gray-600">
                  {f.label}
                </label>
                <Input
                  id={f.id}
                  type={show ? "text" : "password"}
                  autoComplete={f.auto}
                  autoFocus={index === 0}
                  value={f.value}
                  onChange={(e) => f.set(e.target.value)}
                  onKeyDown={caps}
                  onKeyUp={caps}
                  maxLength={200}
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
            <span>{tr("Kamida {{count}} belgi", { count: PASSWORD_MIN_LENGTH })}</span>
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-pressed={show}
              className="flex items-center gap-1.5 rounded-md px-1.5 py-1 font-medium text-gray-600 hover:text-gray-900"
            >
              {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {show ? tr("Parolni yashirish") : tr("Parolni ko'rsatish")}
            </button>
          </div>

          {capsOn && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-600">
              <AlertCircle className="h-3.5 w-3.5" />
              {tr("Caps Lock yoqiq — parol katta harflarda yozilmoqda")}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-600"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={close} disabled={change.isPending}>
              {tr("Bekor qilish")}
            </Button>
            <Button type="submit" size="sm" disabled={change.isPending}>
              {change.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {tr("Saqlash")}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
