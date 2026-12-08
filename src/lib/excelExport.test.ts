import { type AxiosAdapter, type InternalAxiosRequestConfig } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { api } from "./api"
import { SHEET_ROWS_MAX, exportErrorMessage, exportFileName, fetchAllRows, periodLabel } from "./excelExport"

const originalAdapter = api.defaults.adapter

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  vi.stubGlobal("window", { location: { pathname: "/finance", href: "" } })
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
  vi.unstubAllGlobals()
})

/** `total` ta qatorli ro'yxat; sarlavhada jami son bo'lishi yoki bo'lmasligi mumkin */
const server = (total: number, withHeader: boolean) => {
  const calls: InternalAxiosRequestConfig[] = []
  const adapter: AxiosAdapter = async (config) => {
    calls.push(config)
    const { skip, limit } = config.params
    const data = Array.from({ length: Math.max(0, Math.min(limit, total - skip)) }, (_, i) => ({ n: skip + i }))
    return { data, status: 200, statusText: "OK", headers: withHeader ? { "x-total-count": String(total) } : {}, config }
  }
  return { calls, adapter }
}

describe("fayl nomi va davr", () => {
  it("fayl tizimi qabul qilmaydigan belgilar olib tashlanadi", () => {
    expect(exportFileName('Xarajatlar 2026-12-01 — 2026-12-08')).toBe("Xarajatlar 2026-12-01 — 2026-12-08.xlsx")
    expect(exportFileName('a/b:c*d?"e<f>g|h')).toBe("a b c d e f g h.xlsx")
    expect(exportFileName("  ")).toBe("hisobot.xlsx")
  })

  it("davr: oraliq, bitta kun, ochiq oraliq", () => {
    expect(periodLabel("2026-12-01", "2026-12-08")).toBe("2026-12-01 — 2026-12-08")
    expect(periodLabel("2026-12-04", "2026-12-04")).toBe("2026-12-04")
    expect(periodLabel("2026-12-04", "")).toBe("2026-12-04")
    expect(periodLabel("", "")).toBe("barcha davr")
  })
})

describe("ro'yxatning hammasini olish", () => {
  it("sahifalab oxirigacha oladi (jami son sarlavhada)", async () => {
    const { calls, adapter } = server(1200, true)
    api.defaults.adapter = adapter
    const rows = await fetchAllRows<{ n: number }>("/finance/payments", { date_from: "2026-12-01", include_shop: true })
    expect(rows).toHaveLength(1200)
    expect(rows.at(-1)).toEqual({ n: 1199 })
    expect(calls.map((c) => [c.params.skip, c.params.limit])).toEqual([[0, 500], [500, 500], [1000, 500]])
    expect(calls[0].params).toMatchObject({ date_from: "2026-12-01", include_shop: true })
  })

  it("sarlavha bo'lmasa — to'lmagan sahifagacha", async () => {
    const { calls, adapter } = server(1000, false)
    api.defaults.adapter = adapter
    expect(await fetchAllRows("/expenses/", {})).toHaveLength(1000)
    expect(calls).toHaveLength(3) // 500 + 500 + bo'sh sahifa
  })

  it("bo'sh ro'yxat va bitta sahifa — bitta so'rov", async () => {
    for (const total of [0, 7]) {
      const { calls, adapter } = server(total, true)
      api.defaults.adapter = adapter
      expect(await fetchAllRows("/finance/invoices", {})).toHaveLength(total)
      expect(calls).toHaveLength(1)
    }
  })

  it("chegaradan oshsa — xato (fayl jimgina chala chiqmaydi)", async () => {
    api.defaults.adapter = server(SHEET_ROWS_MAX + 1, true).adapter
    await expect(fetchAllRows("/finance/payments", {})).rejects.toThrow(/juda ko'p/)
    // Xodim aynan shu matnni ko'radi (umumiy "xatolik yuz berdi" emas)
    const error = await fetchAllRows("/finance/payments", {}).catch((e) => e)
    expect(exportErrorMessage(error)).toMatch(/juda ko'p/)
    expect(exportErrorMessage({ response: { data: { detail: "Ruxsat yo'q" } } })).toBe("Ruxsat yo'q")
    const exact = server(SHEET_ROWS_MAX, true)
    api.defaults.adapter = exact.adapter
    expect(await fetchAllRows("/finance/payments", {})).toHaveLength(SHEET_ROWS_MAX)
  })
})
