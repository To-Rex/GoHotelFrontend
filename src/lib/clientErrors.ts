import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios"

/* Serverdan JAVOB OLINMAGAN so'rovlar — eslab qolish va keyin xabar qilish.

   So'rov serverga yetib bormasa (internet uzildi, ulanish kesildi), server
   bundan bexabar: jurnalida hech narsa qolmaydi va "nega saqlanmadi" degan
   savolga javob topilmaydi. Shuning uchun bunday so'rov brauzerda
   (localStorage) eslab qolinadi va aloqa tiklangach — keyingi muvaffaqiyatli
   javobdan so'ng — serverga alohida xabar qilinadi (POST /client-errors).
   Panel so'rovlar jurnalida ular «Yetib kelmagan» (499) bo'lib ko'rinadi.

   Qoidalar:
   * so'rov TANASI saqlanmaydi va yuborilmaydi — faqat turi va hajmi;
   * bir xil so'rovning takrori bitta yozuvga yig'iladi (sanog'i bilan) —
     internet yo'q payti fon so'rovlari navbatni to'ldirib yubormasin;
   * navbat chegarali; to'lsa, o'zgartiruvchi so'rov (POST/PUT/...) o'qish
     so'rovini (GET) siqib chiqaradi — saqlanmay qolgan ish muhimroq;
   * bekor qilingan so'rov va sahifa yopilayotgandagi uzilish xato emas. */

export const CLIENT_ERRORS_PATH = "/client-errors"
export const CLIENT_ERRORS_KEY = "gohotel.clientErrors"
export const QUEUE_MAX = 50
/** Xabar yuborish urinishlari orasidagi eng qisqa tanaffus. */
export const FLUSH_GAP_MS = 15_000

export interface ClientFailure {
  /** Mijoz bergan kalit — xabar qayta yuborilsa serverda takrorlanmaydi */
  id: string
  /** Birinchi marta yuz bergan payt (epoch ms) — serverga "necha ms oldin" bo'lib boradi */
  at: number
  method: string
  /** Server ko'radigan manzil: /api/v1/... + so'rov parametrlari */
  path: string
  /** Javob qancha kutilgan */
  duration_ms: number
  code?: string
  message?: string
  content_type?: string
  size?: number
  /** Xato qaysi sahifada yuz bergan */
  page?: string
  online?: boolean
  network?: string
  count: number
}

type TimedConfig = InternalAxiosRequestConfig & { _startedAt?: number }

function bodyInfo(data: unknown): Pick<ClientFailure, "content_type" | "size"> {
  if (typeof FormData !== "undefined" && data instanceof FormData) {
    let size = 0
    data.forEach((value) => {
      size += typeof value === "string" ? value.length : value.size
    })
    return { content_type: "multipart/form-data", size }
  }
  // JSON tana bu paytda allaqachon matnga aylantirilgan
  if (typeof data === "string" && data) return { content_type: "application/json", size: data.length }
  return {}
}

/** Xato "javob olinmagan so'rov"mi — shunday bo'lsa yozuv, aks holda null. */
export function describeFailure(error: unknown, now = Date.now()): ClientFailure | null {
  const e = error as AxiosError | undefined
  const config = e?.config as TimedConfig | undefined
  if (!config || e?.response) return null
  // Bekor qilingan so'rov (sahifa almashdi, React Query to'xtatdi) va brauzer
  // o'zi uzgan so'rov (sahifa yopilmoqda) — tarmoq xatosi emas
  if (axios.isCancel(e) || e?.code === "ERR_CANCELED" || e?.message === "Request aborted") return null

  const url = new URL(axios.getUri(config), "http://local")
  if (url.pathname.endsWith(CLIENT_ERRORS_PATH)) return null // xabarning o'zi

  const nav = typeof navigator !== "undefined" ? navigator : undefined
  const network = (nav as { connection?: { effectiveType?: string } } | undefined)?.connection?.effectiveType
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`,
    at: now,
    method: (config.method || "get").toUpperCase(),
    path: (url.pathname + url.search).slice(0, 2000),
    duration_ms: config._startedAt ? Math.max(0, now - config._startedAt) : 0,
    code: e?.code,
    message: e?.message?.slice(0, 300),
    ...bodyInfo(config.data),
    page: typeof window !== "undefined" ? window.location?.pathname : undefined,
    online: typeof nav?.onLine === "boolean" ? nav.onLine : undefined,
    network,
    count: 1,
  }
}

const sameRequest = (a: ClientFailure, b: ClientFailure) =>
  a.method === b.method && a.code === b.code && a.path.split("?")[0] === b.path.split("?")[0]

/** Navbatga qo'shish: takror — sanoq; to'lsa — yozish so'rovi o'qishnikini siqib chiqaradi. */
export function addFailure(queue: ClientFailure[], failure: ClientFailure): ClientFailure[] {
  const same = queue.find((item) => sameRequest(item, failure))
  if (same) return queue.map((item) => (item === same ? { ...item, count: item.count + 1 } : item))
  if (queue.length < QUEUE_MAX) return [...queue, failure]
  if (failure.method === "GET") return queue
  const read = queue.findIndex((item) => item.method === "GET")
  const victim = read < 0 ? 0 : read
  return [...queue.filter((_, index) => index !== victim), failure]
}

/** Serverga boradigan ko'rinish: vaqt o'rniga "necha ms oldin" — mijoz soati
 *  noto'g'ri bo'lsa ham server vaqtni to'g'ri hisoblaydi. */
export const toReport = (queue: ClientFailure[], now = Date.now()) => ({
  items: queue.map(({ at, ...rest }) => ({ ...rest, age_ms: Math.max(0, now - at) })),
})

export function readFailures(): ClientFailure[] {
  try {
    const value = JSON.parse(localStorage.getItem(CLIENT_ERRORS_KEY) || "[]")
    return Array.isArray(value) ? value : []
  } catch {
    return [] // shaxsiy rejim yoki buzilgan yozuv — navbat bo'sh deb olinadi
  }
}

function writeFailures(queue: ClientFailure[]): void {
  try {
    if (queue.length) localStorage.setItem(CLIENT_ERRORS_KEY, JSON.stringify(queue))
    else localStorage.removeItem(CLIENT_ERRORS_KEY)
  } catch {
    /* Saqlash taqiqlangan/to'la — xabar yo'qoladi, ish to'xtamaydi */
  }
}

let leaving = false
let maybeQueued = true // birinchi tekshiruvgacha noma'lum (oldingi seansdan qolgan bo'lishi mumkin)
let flushing = false
let lastFlush = 0

if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("pagehide", () => (leaving = true))
  window.addEventListener("pageshow", () => (leaving = false))
}

/** Javob olinmagan so'rovni eslab qoladi (boshqa xatolar e'tiborsiz). */
export function recordClientFailure(error: unknown): void {
  if (leaving) return
  const failure = describeFailure(error)
  if (!failure) return
  writeFailures(addFailure(readFailures(), failure))
  maybeQueued = true
}

/** Yig'ilgan yozuvlarni serverga yuboradi. Aloqa borligi ma'lum bo'lganda
 *  chaqiriladi (muvaffaqiyatli javobdan keyin, "online" hodisasida).
 *  Yuborib bo'lmasa navbat joyida qoladi va keyingi safar yana uriniladi. */
export async function flushClientFailures(
  send: (report: ReturnType<typeof toReport>) => Promise<unknown>,
  now = Date.now()
): Promise<void> {
  if (!maybeQueued || flushing || now - lastFlush < FLUSH_GAP_MS) return
  const queue = readFailures()
  if (!queue.length) {
    maybeQueued = false
    return
  }
  // Xabar faqat kirgan foydalanuvchi nomidan qabul qilinadi
  if (!localStorage.getItem("accessToken")) return
  flushing = true
  lastFlush = now
  const drop = () => {
    const sent = new Set(queue.map((item) => item.id))
    writeFailures(readFailures().filter((item) => !sent.has(item.id)))
  }
  try {
    await send(toReport(queue, now))
    drop()
  } catch (error) {
    // Server rad etgan xabar qayta yuborilsa ham o'tmaydi — navbatda abadiy qolmasin
    const status = (error as AxiosError | undefined)?.response?.status
    if (status === 400 || status === 413 || status === 422) drop()
  } finally {
    flushing = false
  }
}

/** Faqat testlar uchun: modul holatini boshlang'ich ko'rinishga qaytaradi. */
export function resetClientFailuresState(): void {
  leaving = false
  maybeQueued = true
  flushing = false
  lastFlush = 0
}
