import { useState, type FormEvent, type ReactNode } from "react"
import { Building2, Loader2, Pencil, Plus, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { apiErrorMessage } from "@/lib/apiError"
import { cn } from "@/lib/utils"
import { tr } from "@/i18n"
import { useHotelAdmins, useSaveHotelAdmin, type HotelAdmin } from "../api/admins"
import {
  adminFormError,
  adminPayload,
  adminToForm,
  branchSummary,
  emptyAdminForm,
  toggleBranch,
  type AdminForm,
} from "../lib/adminForm"

interface BranchOption {
  id: string
  name: string
}

/** Mehmonxona administratorlari va ularning filial mas'uliyati.
 *
 *  Faqat sozlovchi va tizim ma'muri ko'radi (server ham shuni talab qiladi):
 *  administrator o'zining ham, boshqa administratorning ham filial ro'yxatini
 *  o'zgartira olmaydi. */
export function AdminsCard({ branches }: { branches: BranchOption[] }) {
  const { data: admins, isLoading, error: loadError } = useHotelAdmins()
  const save = useSaveHotelAdmin()
  // null — dialog yopiq; id yo'q — yangi administrator
  const [editing, setEditing] = useState<{ id?: string } | null>(null)
  const [form, setForm] = useState<AdminForm>(emptyAdminForm)
  const [error, setError] = useState<string | null>(null)
  const isEdit = !!editing?.id

  const open = (admin?: HotelAdmin) => {
    setForm(admin ? adminToForm(admin) : emptyAdminForm())
    setError(null)
    setEditing({ id: admin?.id })
  }
  const set = (patch: Partial<AdminForm>) => {
    setError(null) // eski xato tuzatilayotgan formada osilib turmasin
    setForm((f) => ({ ...f, ...patch }))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const problem = adminFormError(form, isEdit)
    if (problem) return setError(problem)
    setError(null)
    try {
      await save.mutateAsync({ id: editing?.id, ...adminPayload(form, isEdit) })
      setEditing(null)
    } catch (e) {
      setError(apiErrorMessage(e))
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500">
          {tr("Administratorni barcha filialga yoki faqat tanlangan filiallarga mas'ul qilish mumkin. Cheklangan administrator boshqa filiallarni ko'rmaydi.")}
        </p>
        <Button size="sm" className="h-8 text-xs" onClick={() => open()}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          {tr("Administrator qo'shish")}
        </Button>
      </div>

      {loadError ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
          {apiErrorMessage(loadError)}
        </p>
      ) : isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          {tr("Yuklanmoqda...")}
        </div>
      ) : (
        <ul className="space-y-1.5">
          {(admins || []).map((admin) => (
            <li
              key={admin.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium leading-tight text-gray-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                  {admin.first_name} {admin.last_name}
                  <span className="text-xs font-normal text-gray-400">{admin.username}</span>
                  {admin.status !== "ACTIVE" && (
                    <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">
                      {tr("Nofaol")}
                    </span>
                  )}
                </p>
                <p
                  className={cn(
                    "mt-0.5 flex items-center gap-1 text-xs leading-tight",
                    admin.all_branches
                      ? "text-gray-500"
                      : admin.branch_ids.length
                        ? "text-blue-700"
                        : "text-red-600"
                  )}
                >
                  <Building2 className="h-3 w-3 shrink-0" />
                  {branchSummary(admin, branches)}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => open(admin)}
              >
                <Pencil className="mr-1 h-3.5 w-3.5" />
                {tr("Tahrirlash")}
              </Button>
            </li>
          ))}
          {admins?.length === 0 && (
            <li className="py-3 text-sm text-gray-400">{tr("Administrator yo'q")}</li>
          )}
        </ul>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogTitle className="text-base font-bold">
            {isEdit ? tr("Administratorni tahrirlash") : tr("Yangi administrator")}
          </DialogTitle>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr("Ism *")}>
                <Input value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} />
              </Field>
              <Field label={tr("Familiya")}>
                <Input value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} />
              </Field>
              <Field label={tr("Login *")}>
                <Input
                  value={form.username}
                  onChange={(e) => set({ username: e.target.value })}
                  placeholder={tr("Kamida 3 belgi")}
                  autoComplete="off"
                />
              </Field>
              <Field label={isEdit ? tr("Yangi parol") : tr("Parol *")}>
                <Input
                  type="password"
                  value={form.password}
                  onChange={(e) => set({ password: e.target.value })}
                  placeholder={
                    isEdit ? tr("O'zgartirmaslik uchun bo'sh qoldiring") : tr("Kamida 6 belgi")
                  }
                  autoComplete="new-password"
                />
              </Field>
              <Field label={tr("Telefon")}>
                <Input
                  value={form.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                  placeholder="+998..."
                />
              </Field>
              {isEdit && (
                <label className="flex items-center gap-2 self-end pb-2 text-sm text-gray-700">
                  <Checkbox
                    checked={form.active}
                    onCheckedChange={(v) => set({ active: v === true })}
                  />
                  {tr("Faol (tizimga kira oladi)")}
                </label>
              )}
            </div>

            <fieldset className="space-y-2 rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-xs font-semibold text-gray-700">
                {tr("Mas'ul filiallar")}
              </legend>
              <label className="flex items-start gap-2 text-sm text-gray-800">
                <input
                  type="radio"
                  name="admin-branch-scope"
                  className="mt-1"
                  checked={form.allBranches}
                  onChange={() => set({ allBranches: true })}
                />
                <span>
                  {tr("Barcha filiallar")}
                  <span className="block text-xs text-gray-500">
                    {tr("Keyin ochiladigan filiallar ham kiradi")}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm text-gray-800">
                <input
                  type="radio"
                  name="admin-branch-scope"
                  className="mt-1"
                  checked={!form.allBranches}
                  onChange={() => set({ allBranches: false })}
                />
                <span>
                  {tr("Faqat tanlangan filiallar")}
                  <span className="block text-xs text-gray-500">
                    {tr("Boshqa filiallarning ma'lumoti va xabarnomalari unga ko'rinmaydi")}
                  </span>
                </span>
              </label>
              {!form.allBranches && (
                <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto pl-6 sm:grid-cols-2">
                  {branches.map((b) => (
                    <label key={b.id} className="flex items-center gap-2 text-sm text-gray-700">
                      <Checkbox
                        checked={form.branchIds.includes(b.id)}
                        onCheckedChange={() => set({ branchIds: toggleBranch(form.branchIds, b.id) })}
                      />
                      <span className="truncate">{b.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            {error && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                {tr("Bekor qilish")}
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                {tr("Saqlash")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1">
    <label className="text-xs font-medium text-gray-600">{label}</label>
    {children}
  </div>
)
