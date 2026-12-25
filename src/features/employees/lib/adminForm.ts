import { tr } from "@/i18n"
import type { HotelAdmin, HotelAdminPayload } from "../api/admins"

/** Administrator formasi (Xodimlar sahifasi → Administratorlar). */
export interface AdminForm {
  firstName: string
  lastName: string
  phone: string
  username: string
  password: string
  active: boolean
  allBranches: boolean
  branchIds: string[]
}

export const emptyAdminForm = (): AdminForm => ({
  firstName: "",
  lastName: "",
  phone: "",
  username: "",
  password: "",
  active: true,
  allBranches: true,
  branchIds: [],
})

export const adminToForm = (admin: HotelAdmin): AdminForm => ({
  firstName: admin.first_name,
  lastName: admin.last_name || "",
  phone: admin.phone || "",
  username: admin.username,
  password: "",
  active: admin.status === "ACTIVE",
  allBranches: admin.all_branches,
  branchIds: admin.all_branches ? [] : admin.branch_ids,
})

export const toggleBranch = (ids: string[], id: string): string[] =>
  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]

/** Filial tanlovidagi xato (panel ham ishlatadi). */
export const branchChoiceError = (allBranches: boolean, branchIds: string[]) =>
  !allBranches && branchIds.length === 0 ? tr("Kamida bitta filial tanlang") : null

/** Birinchi xato yoki `null`. Tahrirlashda parol ixtiyoriy. */
export function adminFormError(form: AdminForm, editing: boolean): string | null {
  if (!form.firstName.trim()) return tr("Ismni kiriting")
  if (form.username.trim().length < 3)
    return tr("Login kamida 3 belgidan iborat bo'lishi kerak")
  if ((!editing || form.password) && form.password.length < 6)
    return tr("Parol kamida 6 belgidan iborat bo'lishi kerak")
  return branchChoiceError(form.allBranches, form.branchIds)
}

export function adminPayload(form: AdminForm, editing: boolean): HotelAdminPayload {
  const payload: HotelAdminPayload = {
    first_name: form.firstName.trim(),
    last_name: form.lastName.trim(),
    phone: form.phone.trim() || null,
    username: form.username.trim(),
    all_branches: form.allBranches,
    branch_ids: form.allBranches ? [] : form.branchIds,
  }
  if (form.password) payload.password = form.password
  if (editing) payload.status = form.active ? "ACTIVE" : "INACTIVE"
  return payload
}

/** "Barcha filiallar" yoki mas'ul filiallar nomlari. */
export function branchSummary(
  admin: Pick<HotelAdmin, "all_branches" | "branch_ids">,
  branches: { id: string; name: string }[]
): string {
  if (admin.all_branches) return tr("Barcha filiallar")
  const names = branches.filter((b) => admin.branch_ids.includes(b.id)).map((b) => b.name)
  return names.length ? names.join(", ") : tr("Filial biriktirilmagan")
}
