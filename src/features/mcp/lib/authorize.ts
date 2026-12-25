/* AI ilova (Claude, ChatGPT...) ulanishi — rozilik sahifasi manzili.

   Ilova xodimni `/oauth/authorize?client_id=...` ga yuboradi. Xodim
   tizimga kirmagan bo'lsa manzil eslab qolinadi va kirgandan keyin
   o'sha sahifaga qaytariladi (LandingRedirect). */

export const AUTHORIZE_ROUTE = "/oauth/authorize"

const FIELDS = [
  "client_id",
  "redirect_uri",
  "response_type",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const

export type AuthorizeParams = Partial<Record<(typeof FIELDS)[number], string>>

/** Manzildagi faqat OAuth maydonlari (boshqa parametrlar serverga ketmaydi). */
export function authorizeParams(search: string): AuthorizeParams {
  const query = new URLSearchParams(search)
  const out: AuthorizeParams = {}
  for (const field of FIELDS) {
    const value = query.get(field)
    if (value !== null) out[field] = value
  }
  return out
}

/* Ilova nomini o'zi aytadi (ishonchli emas) — kimligini rozilikdan keyin
   qaytadigan manzil ko'rsatadi. Tanish manzillar: Claude, ChatGPT va shu
   kompyuterning o'zi (lokal ilovalar). Boshqasi uchun qat'iy ogohlantirish. */
const KNOWN_HOSTS = ["claude.ai", "chatgpt.com", "localhost", "127.0.0.1"]

export const isKnownHost = (host: string) => KNOWN_HOSTS.includes(host.toLowerCase())

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">

const KEY = "mcp-authorize"
/** Shundan eski so'rovga qaytarilmaydi: xodim allaqachon boshqa ish bilan band */
const TTL_MS = 10 * 60_000

export function rememberAuthorize(search: string, now = Date.now(), store: Store = sessionStorage) {
  store.setItem(KEY, JSON.stringify({ search, at: now }))
}

export function forgetAuthorize(store: Store = sessionStorage) {
  store.removeItem(KEY)
}

/** Kirishdan oldin boshlangan ulanish so'rovi manzili (yangi bo'lsa). */
export function pendingAuthorize(now = Date.now(), store: Store = sessionStorage): string | null {
  try {
    const saved = JSON.parse(store.getItem(KEY) || "null")
    if (!saved || typeof saved.search !== "string" || now - saved.at > TTL_MS || now < saved.at) return null
    return AUTHORIZE_ROUTE + saved.search
  } catch {
    return null
  }
}
