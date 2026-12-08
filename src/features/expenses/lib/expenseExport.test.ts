import { describe, expect, it } from "vitest"

import type { Expense } from "@/types/api"
import { expenseSheets } from "./expenseExport"
import { groupExpenses } from "./expenseGroups"

/* Xarajatlar Excel hisoboti: ro'yxat (bitta xarajat — bitta qator) va ikki
   yig'ma. Uch varaqning jami bir xil chiqishi shart. */

const expense = (extra: Partial<Expense>): Expense => ({
  id: "e1", hotel_id: "h1", title: "Suv", category: "Kommunal", amount: 100000, payment_method: "CASH",
  expense_date: "2026-12-04", created_by: "u1", created_by_name: "Ali", created_at: "2026-12-04T06:30:00+00:00",
  ...extra,
})

const rows = [
  expense({}),
  expense({ id: "e2", title: "Ta'mir", category: null, amount: 60000, split_group: "g1", notes: "kran" }),
  expense({ id: "e3", title: "Ta'mir", category: null, amount: 40000, payment_method: "ONLINE", split_group: "g1", notes: "kran" }),
  expense({ id: "e4", title: "Gaz", amount: 50000, payment_method: "CARD", expense_date: "2026-12-05T00:00:00",
            edit_history: [{ at: "2026-12-05T08:00:00+00:00", changes: { amount: { old: 40000, new: 50000 } } }] }),
]

describe("xarajatlar eksporti", () => {
  const [list, categories, methods] = expenseSheets(groupExpenses(rows))

  it("ro'yxat: qisman to'lov bitta qator, summa — yig'indi, to'lov bo'laklari bilan", () => {
    expect(list.rows).toHaveLength(3)
    expect(list.columns.map((c) => c.key)).toEqual(["date", "title", "category", "method", "amount", "notes", "user", "created", "edited"])
    expect(list.rows[1]).toMatchObject({ date: "2026-12-04", title: "Ta'mir", category: "Boshqa", amount: 100000, notes: "kran", user: "Ali", edited: null })
    expect(list.rows[1].method).toContain("60")
    expect(list.rows[1].method).toContain("+")
    expect(list.rows[0]).toMatchObject({ method: "Naqd pul", created: "2026-12-04T06:30:00+00:00" })
  })

  it("sana kun ko'rinishida, tahrirlangani belgilanadi", () => {
    expect(list.rows[2]).toMatchObject({ date: "2026-12-05", edited: "Ha" })
  })

  it("ustun turlari aniq berilgan (taxmin qilinmaydi)", () => {
    expect(Object.fromEntries(list.columns.map((c) => [c.key, c.kind]))).toMatchObject({ date: "date", amount: "money", created: "datetime", title: "text" })
  })

  it("toifalar bo'yicha: toifasiz — «Boshqa», kattasi birinchi", () => {
    expect(categories.rows).toEqual([
      { name: "Kommunal", count: 2, amount: 150000 },
      { name: "Boshqa", count: 1, amount: 100000 },
    ])
  })

  it("to'lov turlari bo'yicha: qisman to'lov har bo'lagi o'z turiga", () => {
    expect(methods.rows).toEqual([
      { name: "Naqd pul", count: 2, amount: 160000 },
      { name: "Bank kartasi", count: 1, amount: 50000 },
      { name: "Online to'lov", count: 1, amount: 40000 },
    ])
  })

  it("uch varaqning jami bir xil", () => {
    const sum = (sheet: { rows: Array<Record<string, unknown>> }) => sheet.rows.reduce((s, r) => s + Number(r.amount), 0)
    expect([sum(list), sum(categories), sum(methods)]).toEqual([250000, 250000, 250000])
  })

  it("bo'sh ro'yxat — sarlavhali bo'sh varaqlar", () => {
    const sheets = expenseSheets([])
    expect(sheets.map((s) => s.rows.length)).toEqual([0, 0, 0])
    expect(sheets.every((s) => s.columns.length > 0)).toBe(true)
  })
})
