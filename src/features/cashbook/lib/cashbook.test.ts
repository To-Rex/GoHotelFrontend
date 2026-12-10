import { describe, expect, it } from "vitest"

import { groupExpenses } from "@/features/expenses/lib/expenseGroups"
import type { Expense } from "@/types/api"
import type { CashFlow, Income } from "../api/cashbook"
import {
  EMPTY_JOURNAL_FILTERS,
  activeDays,
  applyJournalFilters,
  flowDays,
  flowSheets,
  flowTotals,
  journalRows,
  journalSheet,
  journalTotals,
} from "./cashbook"

/* Kirim-chiqim jurnali va pul aylanmasi: kirim va chiqim bitta ro'yxatda,
   "qoldiqni belgilash" pul harakati emas, tenglik (dastlabki + kirim −
   chiqim + tuzatish = oxirgi) har ko'rinishda saqlanadi. */

const income = (extra: Partial<Income>): Income => ({
  id: "i1", hotel_id: "h1", kind: "INCOME", title: "Zal ijarasi", category: "Ijara", amount: 200_000,
  payment_method: "CASH", income_date: "2026-12-04", created_by: "u1", created_by_name: "Ali",
  created_at: "2026-12-04T06:00:00+00:00", ...extra,
})

const expense = (extra: Partial<Expense>): Expense => ({
  id: "e1", hotel_id: "h1", title: "Gaz", category: "Kommunal", amount: 50_000, payment_method: "CASH",
  expense_date: "2026-12-04", created_by: "u2", created_by_name: "Vali", created_at: "2026-12-04T08:00:00+00:00",
  ...extra,
})

const rows = journalRows(
  [
    income({}),
    income({ id: "i2", category: null, amount: 30_000, payment_method: "CREDIT_CARD", income_date: "2026-12-05",
             created_at: "2026-12-05T09:00:00+00:00" }),
    income({ id: "i3", kind: "OPENING", title: "Boshlang'ich qoldiq", category: null, amount: 900_000, income_date: "2026-12-01" }),
  ],
  groupExpenses([
    expense({}),
    expense({ id: "e2", title: "Ta'mir", category: null, amount: 60_000, split_group: "g1", expense_date: "2026-12-05" }),
    expense({ id: "e3", title: "Ta'mir", category: null, amount: 40_000, payment_method: "ONLINE", split_group: "g1", expense_date: "2026-12-05" }),
  ])
)

describe("kirim-chiqim jurnali", () => {
  it("bitta ro'yxat: yangi sana birinchi, bir kunda keyin kiritilgani birinchi", () => {
    expect(rows.map((r) => [r.type, r.date, r.title])).toEqual([
      ["in", "2026-12-05", "Zal ijarasi"],
      ["out", "2026-12-05", "Ta'mir"],
      ["out", "2026-12-04", "Gaz"],
      ["in", "2026-12-04", "Zal ijarasi"],
      ["mark", "2026-12-01", "Qoldiqni belgilash"],
    ])
  })

  it("qisman to'langan xarajat — bitta qator, ishora turiga qarab", () => {
    const split = rows[1]
    expect(split).toMatchObject({ amount: 100_000, signed: -100_000, category: "Boshqa", methodKeys: ["CASH", "ONLINE"] })
    expect(split.method).toContain("+")
    expect(rows[0]).toMatchObject({ signed: 30_000, category: "Boshqa", methodKeys: ["CARD"], method: "Bank kartasi" })
  })

  it("qoldiq belgisi yig'indilarga kirmaydi", () => {
    expect(rows[4]).toMatchObject({ type: "mark", signed: 0, amount: 900_000, category: null })
    expect(journalTotals(rows)).toEqual({ inflow: 230_000, outflow: 150_000, net: 80_000, inCount: 2, outCount: 2 })
  })

  it("filtr: turi va to'lov turi (qisman to'lov har bo'lagi bilan topiladi)", () => {
    expect(applyJournalFilters(rows, EMPTY_JOURNAL_FILTERS)).toHaveLength(5)
    expect(applyJournalFilters(rows, { type: "in", method: "" }).map((r) => r.type)).toEqual(["in", "in"])
    expect(applyJournalFilters(rows, { type: "out", method: "ONLINE" }).map((r) => r.title)).toEqual(["Ta'mir"])
    expect(applyJournalFilters(rows, { type: "all", method: "CARD" }).map((r) => r.key)).toEqual(["i:i2"])
  })

  it("Excel: kirim va chiqim alohida ustunda, belgi summasi izohda", () => {
    const sheet = journalSheet(rows)
    expect(sheet.columns.map((c) => c.key)).toEqual([
      "date", "type", "title", "category", "method", "inflow", "outflow", "notes", "user", "created",
    ])
    expect(sheet.rows[0]).toMatchObject({ type: "Kirim", inflow: 30_000, outflow: null })
    expect(sheet.rows[1]).toMatchObject({ type: "Chiqim", inflow: null, outflow: 100_000 })
    expect(sheet.rows[4]).toMatchObject({ type: "Qoldiq", inflow: null, outflow: null })
    expect(String(sheet.rows[4].notes)).toContain("900")
    const keys = sheet.columns.map((c) => c.key).sort()
    for (const row of sheet.rows) expect(Object.keys(row).sort()).toEqual(keys)
  })
})

const flow: CashFlow = {
  date_from: "2026-12-01", date_to: "2026-12-03",
  methods: [
    { method: "CASH", opening: 1000, payments: 500, shop: 80, other: 40, expenses: 120, refunds: 100,
      inflow: 620, outflow: 220, adjustment: -50, closing: 1350, anchor_date: "2026-12-02" },
    { method: "CARD", opening: 0, payments: 300, shop: 0, other: 0, expenses: 0, refunds: 0,
      inflow: 300, outflow: 0, adjustment: 0, closing: 300, anchor_date: null },
  ],
  days: [
    { date: "2026-12-01", rows: [{ method: "CASH", opening: 1000, inflow: 500, outflow: 120, closing: 1380 }] },
    { date: "2026-12-02", rows: [
      { method: "CASH", opening: 1330, inflow: 120, outflow: 100, closing: 1350 },
      { method: "CARD", opening: 0, inflow: 300, outflow: 0, closing: 300 },
    ] },
    { date: "2026-12-03", rows: [
      { method: "CASH", opening: 1350, inflow: 0, outflow: 0, closing: 1350 },
      { method: "CARD", opening: 300, inflow: 0, outflow: 0, closing: 300 },
    ] },
  ],
  sources: {
    payments: { total: 800, count: 3 }, shop: { total: 80, count: 1 }, other: { total: 40, count: 1 },
    expenses: { total: 120, count: 2 }, refunds: { total: 100, count: 1 },
  },
  income_categories: [{ name: "Ijara", total: 40, count: 1 }],
  expense_categories: [{ name: "Gaz", total: 120, count: 2 }],
}

describe("pul aylanmasi", () => {
  it("yig'ma: hammasi yoki bitta to'lov turi; tenglik saqlanadi", () => {
    const all = flowTotals(flow)
    expect(all).toMatchObject({ opening: 1000, inflow: 920, outflow: 220, adjustment: -50, closing: 1650 })
    expect(all.opening + all.inflow - all.outflow + all.adjustment).toBe(all.closing)
    expect(flowTotals(flow, "CARD")).toMatchObject({ opening: 0, inflow: 300, closing: 300 })
    expect(flowTotals(flow, "ONLINE")).toMatchObject({ opening: 0, closing: 0 })
  })

  it("kunlar: to'lov turlari qo'shiladi, harakatsiz kun ekranda yashiriladi", () => {
    const days = flowDays(flow)
    expect(days[1]).toEqual({ date: "2026-12-02", opening: 1330, inflow: 420, outflow: 100, closing: 1650 })
    expect(days[2]).toEqual({ date: "2026-12-03", opening: 1650, inflow: 0, outflow: 0, closing: 1650 })
    expect(flowDays(flow, "CARD")[0]).toEqual({ date: "2026-12-01", opening: 0, inflow: 0, outflow: 0, closing: 0 })
    expect(activeDays(days).map((d) => d.date)).toEqual(["2026-12-01", "2026-12-02"])
    // Qoldiq belgilangan kun harakatsiz bo'lsa ham ko'rinadi (qoldiq sakraydi)
    const quiet = { inflow: 0, outflow: 0 }
    const marked = [
      { date: "a", opening: 0, closing: 0, ...quiet },
      { date: "b", opening: 500, closing: 500, ...quiet },
      { date: "c", opening: 500, closing: 500, ...quiet },
    ]
    expect(activeDays(marked).map((d) => d.date)).toEqual(["b"])
  })

  it("Excel: to'rt varaq; tuzatish ustuni faqat bo'lsa chiqadi", () => {
    const sheets = flowSheets(flow)
    expect(sheets.map((s) => s.name)).toEqual(["Pul aylanmasi", "Kunlar bo'yicha", "Kirim tarkibi", "Chiqim tarkibi"])
    expect(sheets[0].columns.map((c) => c.key)).toContain("adjustment")
    expect(sheets[0].rows[0]).toMatchObject({ method: "Naqd pul", opening: 1000, closing: 1350, adjustment: -50 })
    expect(flowSheets(flow, "CARD")[0].columns.map((c) => c.key)).not.toContain("adjustment")
    // Kunlik qoldiqlar qo'shilmaydi — "Jami" faqat kirim va chiqimga
    const kinds = Object.fromEntries(sheets[1].columns.map((c) => [c.key, c.kind]))
    expect(kinds).toMatchObject({ opening: "number", closing: "number", inflow: "money", outflow: "money" })
    expect(sheets[1].rows).toHaveLength(3)
    expect(sheets[2].rows.map((r) => r.name)).toEqual(["Bron to'lovlari", "Do'kon", "Boshqa kirimlar: Ijara"])
    expect(sheets[3].rows.map((r) => r.name)).toEqual(["Gaz", "Qaytarimlar"])
    for (const sheet of sheets) {
      const keys = sheet.columns.map((c) => c.key).sort()
      for (const row of sheet.rows) expect(Object.keys(row).sort()).toEqual(keys)
    }
  })
})
