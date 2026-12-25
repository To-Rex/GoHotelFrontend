import { describe, expect, it } from "vitest"
import type { HotelAdmin } from "../api/admins"
import {
  adminFormError,
  adminPayload,
  adminToForm,
  branchSummary,
  emptyAdminForm,
  toggleBranch,
} from "./adminForm"

const BRANCHES = [
  { id: "m", name: "Markaz" },
  { id: "c", name: "Chilonzor" },
  { id: "y", name: "Yunusobod" },
]

const admin = (over: Partial<HotelAdmin> = {}): HotelAdmin => ({
  id: "1",
  username: "sardor",
  first_name: "Sardor",
  last_name: "Aliyev",
  phone: null,
  email: null,
  status: "ACTIVE",
  last_login_at: null,
  all_branches: true,
  branch_ids: [],
  ...over,
})

const valid = { ...emptyAdminForm(), firstName: "Sardor", username: "sardor", password: "secret1" }

describe("administrator formasi", () => {
  it("yangi administrator: ism, login, parol va filial tekshiriladi", () => {
    expect(adminFormError(valid, false)).toBeNull()
    expect(adminFormError({ ...valid, firstName: "  " }, false)).toBe("Ismni kiriting")
    expect(adminFormError({ ...valid, username: "ab" }, false)).toContain("Login")
    expect(adminFormError({ ...valid, password: "123" }, false)).toContain("Parol")
    expect(adminFormError({ ...valid, allBranches: false }, false)).toBe("Kamida bitta filial tanlang")
    expect(adminFormError({ ...valid, allBranches: false, branchIds: ["c"] }, false)).toBeNull()
  })

  it("tahrirlashda parol ixtiyoriy, lekin kiritilsa — kamida 6 belgi", () => {
    expect(adminFormError({ ...valid, password: "" }, true)).toBeNull()
    expect(adminFormError({ ...valid, password: "123" }, true)).toContain("Parol")
  })

  it("so'rov tanasi: bo'sh parol yuborilmaydi, holat faqat tahrirlashda", () => {
    const created = adminPayload({ ...valid, firstName: " Sardor ", phone: " " }, false)
    expect(created).toEqual({
      first_name: "Sardor",
      last_name: "",
      phone: null,
      username: "sardor",
      password: "secret1",
      all_branches: true,
      branch_ids: [],
    })
    const edited = adminPayload(
      { ...valid, password: "", active: false, allBranches: false, branchIds: ["c", "y"] },
      true
    )
    expect(edited.password).toBeUndefined()
    expect(edited).toMatchObject({ status: "INACTIVE", all_branches: false, branch_ids: ["c", "y"] })
  })

  it("barcha filial tanlansa eski ro'yxat yuborilmaydi", () => {
    expect(adminPayload({ ...valid, allBranches: true, branchIds: ["c"] }, true).branch_ids).toEqual([])
  })

  it("mavjud administrator formaga to'g'ri tushadi", () => {
    const form = adminToForm(admin({ all_branches: false, branch_ids: ["c"], status: "INACTIVE", phone: "+998" }))
    expect(form).toMatchObject({ allBranches: false, branchIds: ["c"], active: false, phone: "+998", password: "" })
    expect(adminToForm(admin()).branchIds).toEqual([])
  })

  it("filialni belgilash / olib tashlash", () => {
    expect(toggleBranch(["c"], "y")).toEqual(["c", "y"])
    expect(toggleBranch(["c", "y"], "c")).toEqual(["y"])
  })

  it("mas'uliyat qisqacha", () => {
    expect(branchSummary(admin(), BRANCHES)).toBe("Barcha filiallar")
    expect(branchSummary(admin({ all_branches: false, branch_ids: ["y", "c"] }), BRANCHES)).toBe(
      "Chilonzor, Yunusobod"
    )
    expect(branchSummary(admin({ all_branches: false, branch_ids: [] }), BRANCHES)).toBe(
      "Filial biriktirilmagan"
    )
  })
})
