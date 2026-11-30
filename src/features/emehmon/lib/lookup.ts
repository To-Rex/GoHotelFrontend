import type { EmehmonForm } from "./emehmon"

/* «Bazadan tekshirish» — EHTIYOTKOR avtomatik qidiruv.

   E-mehmon bu usulni qattiq cheklaydi (daqiqasiga 15, kuniga 300 so'rov va
   ketma-ket "topilmadi"dan keyin vaqtincha yopadi). Shuning uchun so'rov:

   * faqat pasport raqami TO'LIQ va tug'ilgan sana to'liq bo'lganda ketadi —
     har harf yozilganda emas;
   * bir xil pasport + sana uchun bir martagina: natija (topilmagani ham)
     shu yerda eslab qolinadi, bir vaqtdagi ikki so'rov bittaga birlashadi;
   * server "to'xtat" desa, avtomatik qidiruv ma'lum vaqtga o'chadi.

   Server tomonda ham xuddi shunday himoya bor (emehmon_service.lookup). */

export interface LookupResult {
  found: boolean
  person?: Partial<EmehmonForm>
  source?: string | null
  birth_place?: string | null
  /** So'rov E-mehmon'ga yuborilmadi (limitni tejash) */
  refused?: boolean
  cached?: boolean
  error_code?: string
  error?: string
  meta?: { retry_after?: number; [key: string]: unknown }
}

export type LookupSender = (
  query: { passport_number: string; birth_date: string; citizen_id: number },
  options: { auto: boolean; force: boolean }
) => Promise<LookupResult>

/** O'zbekiston pasporti / ID karta: 2 harf + 7 raqam. */
const UZ_PASSPORT = /^[A-Z]{2}\d{7}$/
/** Chet el hujjati: uzunligi turlicha — kamida 6 ta belgi. */
const FOREIGN_PASSPORT = /^[A-Z0-9]{6,15}$/

export const normalizePassport = (value: string | null | undefined) =>
  (value || "").toUpperCase().replace(/[^A-Z0-9]/g, "")

/** Pasport raqami to'liq kiritilganmi. Mahalliy hujjatda format aniq —
 *  yozib bo'linishi bilan ma'lum. Chet el hujjatida uzunlik noma'lum:
 *  `settled` (maydondan chiqilgan yoki yozish to'xtagan) bo'lishi shart —
 *  aks holda chala raqam bilan "topilmadi" yig'ilib, qidiruv bloklanadi. */
export function passportReady(passport: string | null | undefined, local: boolean, settled = true): boolean {
  const value = normalizePassport(passport)
  if (local) return UZ_PASSPORT.test(value)
  return settled && FOREIGN_PASSPORT.test(value)
}

export const validBirthDate = (value: string | null | undefined) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value || "") && !Number.isNaN(Date.parse(value as string))

/** Qidiruv kaliti — uchta maydon ham joyida bo'lsa; aks holda `null`. */
export function lookupKey(
  citizenId: number | null | undefined,
  passport: string | null | undefined,
  birthDate: string | null | undefined
): string | null {
  const value = normalizePassport(passport)
  if (!citizenId || !value || !validBirthDate(birthDate)) return null
  return `${citizenId}|${value}|${birthDate}`
}

const results = new Map<string, LookupResult>()
const inflight = new Map<string, Promise<LookupResult>>()
let autoPausedUntil = 0

/** Shu kalit bo'yicha avval olingan javob (bo'lsa). */
export const cachedLookup = (key: string | null) => (key ? results.get(key) : undefined)

/** Avtomatik qidiruv hozir to'xtatilganmi (server so'ragan). */
export const autoLookupPaused = (nowMs = Date.now()) => nowMs < autoPausedUntil

/** Sinovlar uchun. */
export function resetLookupState() {
  results.clear()
  inflight.clear()
  autoPausedUntil = 0
}

/** Rad javobi (so'rov ketmagan) eslab qolinmaydi — keyinroq qayta urinish mumkin. */
function remember(key: string, result: LookupResult, nowMs: number) {
  if (result.refused) {
    const seconds = Number(result.meta?.retry_after) || 300
    autoPausedUntil = Math.max(autoPausedUntil, nowMs + Math.min(seconds, 3600) * 1000)
    return
  }
  results.set(key, result)
}

/** Qidiruv. `auto` — forma o'zi so'radi: keshda bo'lsa yoki avtomatik rejim
 *  to'xtatilgan bo'lsa tarmoqqa chiqmaydi (`null` — so'rov ketmadi).
 *  `force` — xodim tugmani bosdi: "topilmadi" keshi chetlab o'tiladi. */
export async function lookupPersonOnce(
  send: LookupSender,
  query: { citizenId: number; passport: string; birthDate: string },
  options: { auto?: boolean; force?: boolean; nowMs?: number } = {}
): Promise<LookupResult | null> {
  const { auto = false, force = false } = options
  const key = lookupKey(query.citizenId, query.passport, query.birthDate)
  if (!key) return null
  const known = results.get(key)
  if (known && (known.found || !force)) return known
  if (auto && autoLookupPaused(options.nowMs ?? Date.now())) return null
  const running = inflight.get(key)
  if (running) return running
  const promise = send(
    { passport_number: normalizePassport(query.passport), birth_date: query.birthDate, citizen_id: query.citizenId },
    { auto, force }
  )
    .then((result) => {
      remember(key, result, options.nowMs ?? Date.now())
      return result
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, promise)
  return promise
}
