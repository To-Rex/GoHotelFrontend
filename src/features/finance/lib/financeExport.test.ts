import { describe, expect, it } from "vitest"

import type { Expense, FinanceSummary, Invoice, PaymentRecord } from "@/types/api"
import { financeSheets, staffSheet, type MethodRow } from "./financeExport"

/* Moliya Excel hisoboti: yig'ma varaqlar ekrandagi raqamlar bilan bir xil,
   ro'yxat varaqlari — davrning to'liq yozuvlari. */

const summary: FinanceSummary = {
  income: 1_000_000, payment_count: 4, refunds: 50_000,
  invoice_total: 1_500_000, invoice_discount: 100_000, invoice_paid: 1_000_000, invoice_count: 3,
  debt: 500_000, expense_total: 300_000, expense_count: 2,
  expense_categories: [{ name: "Kommunal", total: 200_000, count: 1 }, { name: "Boshqa", total: 100_000, count: 1 }],
  shop_revenue: 200_000, shop_paid_count: 5, shop_debt: 30_000, shop_debt_count: 1,
  methods: [], penalty_total: 80_000, penalty_count: 2, penalty_paid: 40_000,
}

const methodRows: MethodRow[] = [
  { key: "CASH", label: "Naqd pul", pay: 700_000, shop: 150_000, income: 850_000, expense: 300_000, net: 550_000 },
  { key: "CARD", label: "Bank kartasi", pay: 300_000, shop: 50_000, income: 350_000, expense: 0, net: 350_000 },
]

const payment = (extra: Partial<PaymentRecord>): PaymentRecord => ({
  id: "p1", hotel_id: "h1", amount: 500_000, payment_method: "CASH", payment_date: "2026-12-04",
  created_at: "2026-12-04T07:15:00+00:00", payment_number: "PAY-1", source: "RESERVATION", kind: "ROOM",
  parts: [{ kind: "ROOM", amount: 500_000 }], reservation_number: "RES-9", room_number: "12", guest_name: "Ali Valiyev",
  created_by_name: "Dilnoza", ...extra,
})

const invoice: Invoice = {
  id: "i1", hotel_id: "h1", reservation_id: "r1", guest_id: "g1", invoice_number: "INV-7", invoice_date: "2026-12-04T00:00:00",
  subtotal: 600_000, tax_amount: 0, discount_amount: 100_000, total_amount: 500_000, paid_amount: 300_000,
  status: "PARTIALLY_PAID", created_at: "2026-12-04T05:00:00+00:00", updated_at: "2026-12-04T05:00:00+00:00",
  reservation_number: "RES-9", guest_name: "Ali Valiyev", room_number: "12",
}

const expenses: Expense[] = [
  { id: "e1", hotel_id: "h1", title: "Ta'mir", amount: 60_000, payment_method: "CASH", expense_date: "2026-12-04", created_by: "u1", split_group: "g1" },
  { id: "e2", hotel_id: "h1", title: "Ta'mir", amount: 40_000, payment_method: "ONLINE", expense_date: "2026-12-04", created_by: "u1", split_group: "g1" },
]

const sheets = financeSheets({
  from: "2026-12-01", to: "2026-12-08", summary, methodRows,
  payments: [
    payment({}),
    payment({ id: "p2", source: "SHOP", kind: "SHOP", parts: null, amount: 30_000, payment_method: "CARD", payment_number: null,
              reservation_number: null, room_number: null, guest_name: null, items: [{ product_name: "Suv", quantity: 2 }] }),
    payment({ id: "p3", amount: -50_000, notes: "qaytarildi" }),
  ],
  invoices: [invoice],
  expenses,
  penalties: [{ id: "n1", reservation_id: "r1", kind: "LATE_CHECKOUT", amount: 80_000, note: "2 soat", created_at: "2026-12-04T09:00:00+00:00",
                created_by_name: "Dilnoza", reservation_number: "RES-9", room_number: "12", guest_name: "Ali Valiyev" }],
})
const [overview, methods, categories, payments, invoices, expenseList, penalties] = sheets
const value = (name: string) => overview.rows.find((r) => r.name === name)?.value

describe("moliya eksporti", () => {
  it("varaqlar sahifadagi bo'limlar tartibida", () => {
    expect(sheets.map((s) => s.name)).toEqual(["Umumiy", "To'lov usullari", "Xarajat toifalari", "To'lovlar", "Hisob-fakturalar", "Xarajatlar", "Jarimalar"])
    expect(new Set(sheets.map((s) => s.name)).size).toBe(sheets.length)
  })

  it("umumiy: ekrandagi kartalar bilan bir xil raqamlar", () => {
    expect(overview.rows[0]).toMatchObject({ name: "Hisobot davri", value: null, note: "2026-12-01 — 2026-12-08" })
    expect([value("Tushum (to'lovlar)"), value("Do'kon tushumi"), value("Jami tushum")]).toEqual([1_000_000, 200_000, 1_200_000])
    expect([value("Xarajatlar"), value("Sof natija"), value("Naqd qoldiq")]).toEqual([300_000, 900_000, 550_000])
    expect([value("Qarzdorlik"), value("Qaytarilgan"), value("Jarimalar"), value("Chegirma")]).toEqual([500_000, 50_000, 80_000, 100_000])
    // Turli ko'rsatkichlar qo'shilmaydi — ustun "money" emas, "Jami" qatori chiqmaydi
    expect(overview.columns.find((c) => c.key === "value")?.kind).toBe("number")
  })

  it("to'lov usullari va xarajat toifalari — jadvaldagidek", () => {
    expect(methods.rows[0]).toEqual({ label: "Naqd pul", pay: 700_000, shop: 150_000, income: 850_000, expense: 300_000, net: 550_000 })
    expect(methods.rows).toHaveLength(2)
    expect(categories.rows).toEqual([{ name: "Kommunal", count: 1, total: 200_000 }, { name: "Boshqa", count: 1, total: 100_000 }])
  })

  it("to'lovlar: bron, do'kon va qaytarim", () => {
    expect(payments.rows[0]).toMatchObject({
      date: "2026-12-04", time: "2026-12-04T07:15:00+00:00", number: "PAY-1", purpose: "Xona", reservation: "RES-9",
      room: "12", guest: "Ali Valiyev", method: "Naqd pul", amount: 500_000, user: "Dilnoza",
    })
    expect(payments.rows[1]).toMatchObject({ purpose: "Do'kon", method: "Bank kartasi", amount: 30_000, reservation: null })
    expect(String(payments.rows[1].detail)).toContain("Suv ×2")
    expect(payments.rows[2]).toMatchObject({ purpose: "Qaytarim", amount: -50_000, notes: "qaytarildi" })
  })

  it("hisob-fakturalar: holat nomi va qoldiq", () => {
    expect(invoices.rows[0]).toEqual({
      number: "INV-7", date: "2026-12-04", guest: "Ali Valiyev", reservation: "RES-9", room: "12",
      status: "Qisman to'langan", discount: 100_000, total: 500_000, paid: 300_000, remaining: 200_000,
    })
  })

  it("xarajatlar: qisman to'lov bitta qator; jarimalar: tur nomi bilan", () => {
    expect(expenseList.rows).toHaveLength(1)
    expect(expenseList.rows[0]).toMatchObject({ title: "Ta'mir", amount: 100_000 })
    expect(penalties.rows[0]).toMatchObject({ kind: "Kech chiqish", amount: 80_000, notes: "2 soat", room: "12", time: "2026-12-04T09:00:00+00:00" })
  })

  it("xodimlar: ish vaqti, qabul qilingan pul va chiqim — berilsa alohida varaq", () => {
    const row = {
      user_id: "u1", name: "Dilnoza Rahimova", revenue: 1_030_000, income: 1_000_000, payment_count: 4, refunds: 0,
      shop: 30_000, shop_count: 1, expense: 120_000, expense_count: 2,
      worked_minutes: 990, session_count: 2, other_income: 200_000, other_income_count: 1,
      online_minutes: 750, offline_minutes: 240,
    }
    const sheet = staffSheet([row, { ...row, user_id: null, name: null, worked_minutes: undefined, session_count: undefined, other_income: undefined, online_minutes: undefined, offline_minutes: undefined }])
    expect(sheet.rows[0]).toEqual({
      name: "Dilnoza Rahimova", worked: "16 soat 30 daq", hours: 16.5, sessions: 2, online: 12.5, offline: 4,
      payments: 1_000_000, shop: 30_000, other: 200_000, received: 1_230_000, expense: 120_000,
    })
    // Eski server (ish vaqti yo'q) va o'chirilgan xodim
    expect(sheet.rows[1]).toMatchObject({ name: "Noma'lum", worked: "—", hours: 0, online: 0, offline: 0, other: 0, received: 1_030_000 })
    expect(sheet.columns.every((c) => c.kind)).toBe(true)
    // Soat va smenalar soni qo'shilmaydi ("Jami" faqat pul ustunlarida)
    expect(sheet.columns.filter((c) => c.kind === "money").map((c) => c.key)).toEqual(["payments", "shop", "other", "received", "expense"])

    const withStaff = financeSheets({ from: "", to: "", summary, methodRows, payments: [], invoices: [], expenses: [], penalties: [], staff: [row] })
    expect(withStaff.map((s) => s.name)).toEqual(["Umumiy", "To'lov usullari", "Xarajat toifalari", "To'lovlar", "Xodimlar", "Hisob-fakturalar", "Xarajatlar", "Jarimalar"])
  })

  it("barcha ustunlarning turi berilgan, qatorlarda ortiqcha maydon yo'q", () => {
    for (const sheet of sheets) {
      expect(sheet.columns.every((c) => c.kind)).toBe(true)
      const keys = sheet.columns.map((c) => c.key).sort()
      for (const row of sheet.rows) expect(Object.keys(row).sort()).toEqual(keys)
    }
  })
})
