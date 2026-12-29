/* Administrator yoki menejer xodimni hisobdan chiqardi.

   Server chiqarilgan xodimning har so'roviga (token yangilashga ham) 401 va
   shu kodni qaytaradi. Sessiya tozalanadi va xodim kirish sahifasiga o'tadi —
   u yerda nima bo'lgani yozib qo'yiladi, aks holda sayt o'zi "otib
   yuborgandek" ko'rinardi. Kod `api.ts` va kirish sahifasida kerak. */

export const FORCED_LOGOUT_CODE = "FORCED_LOGOUT"

/** Kirish sahifasi — sababi bilan (to'liq qayta yuklashdan omon qoladi). */
export const FORCED_LOGIN_PATH = "/login?reason=forced"

export const isForcedLogout = (status?: number, code?: unknown): boolean =>
  status === 401 && code === FORCED_LOGOUT_CODE

/** Kirish sahifasi shu sabab bilan ochilganmi (`location.search`). */
export const wasForcedOut = (search: string): boolean =>
  new URLSearchParams(search).get("reason") === "forced"
