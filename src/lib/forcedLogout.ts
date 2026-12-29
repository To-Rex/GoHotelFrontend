/* Sessiya serverda majburan yopilgan: administrator (yoki menejer) xodimni
   hisobdan chiqardi, yoki xodim parolini boshqa qurilmada almashtirdi.

   Server bunday sessiyaning har so'roviga (token yangilashga ham) 401 va
   sabab kodini qaytaradi. Sessiya tozalanadi va xodim kirish sahifasiga
   o'tadi — u yerda nima bo'lgani yozib qo'yiladi, aks holda sayt o'zi "otib
   yuborgandek" ko'rinardi. Kodlar `api.ts` va kirish sahifasida kerak. */

export const FORCED_LOGOUT_CODE = "FORCED_LOGOUT"
export const PASSWORD_CHANGED_CODE = "PASSWORD_CHANGED"

export type ForcedReason = "forced" | "password"

const REASONS: Record<string, ForcedReason> = {
  [FORCED_LOGOUT_CODE]: "forced",
  [PASSWORD_CHANGED_CODE]: "password",
}

/** Kirish sahifasi — sababi bilan (to'liq qayta yuklashdan omon qoladi). */
export const forcedLoginPath = (reason: ForcedReason): string => `/login?reason=${reason}`

/** Server javobi "sessiya majburan yopilgan" bo'lsa — sababi, aks holda null. */
export const forcedReasonOf = (status?: number, code?: unknown): ForcedReason | null =>
  (status === 401 && typeof code === "string" && REASONS[code]) || null

/** Kirish sahifasi qaysi sabab bilan ochilgan (`location.search`). */
export const forcedReasonIn = (search: string): ForcedReason | null => {
  const reason = new URLSearchParams(search).get("reason")
  return reason === "forced" || reason === "password" ? reason : null
}
