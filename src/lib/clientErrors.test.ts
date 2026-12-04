import { AxiosError, CanceledError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { api } from "./api"
import {
  CLIENT_ERRORS_KEY,
  CLIENT_ERRORS_PATH,
  FLUSH_GAP_MS,
  QUEUE_MAX,
  addFailure,
  describeFailure,
  flushClientFailures,
  readFailures,
  recordClientFailure,
  resetClientFailuresState,
  toReport,
  type ClientFailure,
} from "./clientErrors"

/* Serverdan javob olinmagan so'rovlar: eslab qolinadi, aloqa tiklangach
   serverga xabar qilinadi. Tekshiriladi: nima xato hisoblanadi, tana
   saqlanmasligi, takrorlarning yig'ilishi, navbat chegarasi, yuborilgach
   tozalanishi va yuborib bo'lmaganda saqlanib qolishi. */

const config = (extra: Partial<InternalAxiosRequestConfig> & { _startedAt?: number } = {}) =>
  ({ baseURL: "/api/v1", url: "/files/upload", method: "post", headers: {}, ...extra }) as InternalAxiosRequestConfig

const networkError = (cfg = config()) => new AxiosError("Network Error", AxiosError.ERR_NETWORK, cfg, {})

const failure = (extra: Partial<ClientFailure> = {}): ClientFailure => ({
  id: "f1", at: 1_000, method: "POST", path: "/api/v1/files/upload", duration_ms: 0, code: "ERR_NETWORK", count: 1, ...extra,
})

let store: Record<string, string>
const originalAdapter = api.defaults.adapter

beforeEach(() => {
  store = { accessToken: "t" }
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  })
  vi.stubGlobal("window", { location: { pathname: "/reservations", href: "" } })
  resetClientFailuresState()
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
  vi.unstubAllGlobals()
})

describe("javob olinmagan so'rovni aniqlash", () => {
  it("tarmoq xatosi — yozuv: manzil, parametrlar, kutilgan vaqt, sahifa", () => {
    const f = describeFailure(networkError(config({ params: { hotel_id: "h1" }, _startedAt: 4_000 })), 65_000)
    expect(f).toMatchObject({
      method: "POST", path: "/api/v1/files/upload?hotel_id=h1", duration_ms: 61_000,
      code: "ERR_NETWORK", message: "Network Error", page: "/reservations", at: 65_000, count: 1,
    })
    expect(f?.id).toBeTruthy()
  })

  it("tana saqlanmaydi — faqat turi va hajmi", () => {
    const form = new FormData()
    form.append("file", new File([new Uint8Array(5000)], "x.jpg"))
    form.append("entity_type", "guest")
    const upload = describeFailure(networkError(config({ data: form })))
    expect(upload).toMatchObject({ content_type: "multipart/form-data", size: 5005 })
    const json = describeFailure(networkError(config({ data: JSON.stringify({ password: "sir" }) })))
    expect(json).toMatchObject({ content_type: "application/json", size: 18 })
    expect(JSON.stringify([upload, json])).not.toContain("sir")
  })

  it("server javob bergan xato, bekor qilingan va brauzer uzgan so'rov — yozilmaydi", () => {
    const cfg = config()
    const answered = new AxiosError("x", AxiosError.ERR_BAD_REQUEST, cfg, {}, { status: 403, statusText: "", headers: {}, config: cfg, data: {} })
    expect(describeFailure(answered)).toBeNull()
    expect(describeFailure(new CanceledError("canceled", cfg))).toBeNull()
    expect(describeFailure(new AxiosError("Request aborted", AxiosError.ECONNABORTED, cfg, {}))).toBeNull()
    expect(describeFailure(new Error("boshqa xato"))).toBeNull()
  })

  it("xabarning o'zi yuborilmasa — u haqda xabar yozilmaydi", () => {
    expect(describeFailure(networkError(config({ url: CLIENT_ERRORS_PATH })))).toBeNull()
  })

  it("vaqt tugashi ham yoziladi", () => {
    expect(describeFailure(new AxiosError("timeout of 1000ms exceeded", AxiosError.ECONNABORTED, config(), {}))?.code).toBe("ECONNABORTED")
  })
})

describe("navbat", () => {
  it("bir xil so'rovning takrori bitta yozuvda sanaladi (parametri boshqa bo'lsa ham)", () => {
    const queue = addFailure([failure({ method: "GET", path: "/api/v1/reception/scans?a=1" })], failure({ id: "f2", method: "GET", path: "/api/v1/reception/scans?a=2" }))
    expect(queue).toHaveLength(1)
    expect(queue[0]).toMatchObject({ id: "f1", count: 2 })
  })

  it("boshqa manzil, metod yoki xato turi — alohida yozuv", () => {
    let queue = [failure()]
    queue = addFailure(queue, failure({ id: "f2", path: "/api/v1/guests/" }))
    queue = addFailure(queue, failure({ id: "f3", method: "PUT" }))
    queue = addFailure(queue, failure({ id: "f4", code: "ECONNABORTED" }))
    expect(queue.map((f) => f.id)).toEqual(["f1", "f2", "f3", "f4"])
  })

  it("to'lgan navbat: o'qish so'rovi tashlanadi, yozish so'rovi o'qishnikini siqib chiqaradi", () => {
    const full = Array.from({ length: QUEUE_MAX }, (_, i) => failure({ id: `g${i}`, method: i === 3 ? "GET" : "POST", path: `/api/v1/p${i}` }))
    expect(addFailure(full, failure({ id: "new", method: "GET", path: "/api/v1/new" }))).toBe(full)
    const next = addFailure(full, failure({ id: "new", path: "/api/v1/new" }))
    expect(next).toHaveLength(QUEUE_MAX)
    expect(next.some((f) => f.id === "g3")).toBe(false)
    expect(next.at(-1)?.id).toBe("new")
    const writes = full.map((f) => ({ ...f, method: "POST" }))
    expect(addFailure(writes, failure({ id: "new", path: "/api/v1/new" }))[0].id).toBe("g1")
  })

  it("serverga vaqt emas, 'necha ms oldin' boradi", () => {
    expect(toReport([failure({ at: 1_000 })], 301_000).items[0]).toMatchObject({ id: "f1", age_ms: 300_000 })
    expect(toReport([failure({ at: 9_000 })], 1_000).items[0].age_ms).toBe(0)
    expect("at" in toReport([failure()], 2_000).items[0]).toBe(false)
  })
})

describe("eslab qolish va yuborish", () => {
  it("yozuv saqlanadi, yuborilgach navbat tozalanadi", async () => {
    recordClientFailure(networkError())
    recordClientFailure(networkError())
    expect(readFailures()).toHaveLength(1)
    expect(readFailures()[0].count).toBe(2)
    const send = vi.fn().mockResolvedValue({})
    await flushClientFailures(send, 100_000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0].items[0]).toMatchObject({ method: "POST", path: "/api/v1/files/upload", count: 2 })
    expect(store[CLIENT_ERRORS_KEY]).toBeUndefined()
  })

  it("yuborib bo'lmasa navbat qoladi va tanaffusdan keyin yana uriniladi", async () => {
    recordClientFailure(networkError())
    const send = vi.fn().mockRejectedValueOnce(networkError(config({ url: CLIENT_ERRORS_PATH }))).mockResolvedValue({})
    await flushClientFailures(send, 100_000)
    expect(readFailures()).toHaveLength(1)
    await flushClientFailures(send, 100_000 + FLUSH_GAP_MS - 1)
    expect(send).toHaveBeenCalledTimes(1) // tanaffus tugamagan
    await flushClientFailures(send, 100_000 + FLUSH_GAP_MS)
    expect(send).toHaveBeenCalledTimes(2)
    expect(readFailures()).toEqual([])
  })

  it("server rad etgan xabar (422) navbatda abadiy qolmaydi; 500 da qoladi", async () => {
    const cfg = config({ url: CLIENT_ERRORS_PATH })
    const answered = (status: number) =>
      new AxiosError("x", AxiosError.ERR_BAD_REQUEST, cfg, {}, { status, statusText: "", headers: {}, config: cfg, data: {} })
    recordClientFailure(networkError())
    await flushClientFailures(vi.fn().mockRejectedValue(answered(500)), 100_000)
    expect(readFailures()).toHaveLength(1)
    await flushClientFailures(vi.fn().mockRejectedValue(answered(422)), 200_000)
    expect(readFailures()).toEqual([])
  })

  it("yuborilayotgan paytda qo'shilgan yangi yozuv yo'qolmaydi", async () => {
    recordClientFailure(networkError())
    const send = vi.fn().mockImplementation(async () => {
      recordClientFailure(networkError(config({ url: "/guests/" })))
    })
    await flushClientFailures(send, 100_000)
    expect(readFailures().map((f) => f.path)).toEqual(["/api/v1/guests/"])
  })

  it("navbat bo'sh yoki foydalanuvchi kirmagan — hech narsa yuborilmaydi", async () => {
    const send = vi.fn().mockResolvedValue({})
    await flushClientFailures(send, 100_000)
    recordClientFailure(networkError())
    delete store.accessToken
    await flushClientFailures(send, 200_000)
    expect(send).not.toHaveBeenCalled()
    expect(readFailures()).toHaveLength(1)
  })

  it("buzilgan yozuv yoki saqlash taqiqlangan — ish to'xtamaydi", () => {
    store[CLIENT_ERRORS_KEY] = "{buzilgan"
    expect(readFailures()).toEqual([])
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("taqiqlangan") }, setItem: () => { throw new Error("to'la") }, removeItem: () => {} })
    expect(() => recordClientFailure(networkError())).not.toThrow()
  })
})

describe("api bilan birga (butun zanjir)", () => {
  it("uzilgan so'rov eslab qolinadi; keyingi muvaffaqiyatli javobdan so'ng serverga xabar ketadi", async () => {
    const calls: InternalAxiosRequestConfig[] = []
    let online = false
    const adapter: AxiosAdapter = async (cfg) => {
      calls.push(cfg)
      if (!online) throw networkError(cfg)
      return { data: { ok: true }, status: 200, statusText: "OK", headers: {}, config: cfg }
    }
    api.defaults.adapter = adapter

    await expect(api.post("/files/upload", { a: 1 }, { params: { hotel_id: "h1" } })).rejects.toMatchObject({ code: "ERR_NETWORK" })
    expect(readFailures()).toHaveLength(1)
    expect(calls).toHaveLength(1) // aloqa yo'q — xabar yuborishga urinilmaydi

    online = true
    await api.get("/rooms/")
    await vi.waitFor(() => expect(readFailures()).toEqual([]))
    const report = calls.find((c) => c.url === CLIENT_ERRORS_PATH)
    expect(report?.method).toBe("post")
    const item = JSON.parse(report?.data as string).items[0]
    expect(item).toMatchObject({ method: "POST", path: "/api/v1/files/upload?hotel_id=h1", code: "ERR_NETWORK", content_type: "application/json", count: 1 })
    expect(item.age_ms).toBeGreaterThanOrEqual(0)
    expect(calls.filter((c) => c.url === CLIENT_ERRORS_PATH)).toHaveLength(1) // xabar o'zini qayta chaqirmaydi
  })
})
