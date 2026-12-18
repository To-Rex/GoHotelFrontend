/* Xodim faolligi — xodimlar hisobotidagi online/offline hisobi uchun.

   Xodim sichqoncha, klaviatura yoki ekranga tekkanda serverga signal
   yuboriladi — daqiqada ko'pi bilan bir marta. Ochiq qolgan tabning fon
   so'rovlari signal emas: server xodimni oxirgi signaldan 5 daqiqa o'tgach
   offline deb sanaydi (backend: presence_service). */

export const PRESENCE_PING_MS = 60_000

const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const

/** Har chaqiruv — xodimning harakati; `ping` daqiqada ko'pi bilan bir marta ketadi. */
export function throttledPing(ping: () => void, now: () => number = Date.now): () => void {
  let last = -Infinity
  return () => {
    const at = now()
    if (at - last < PRESENCE_PING_MS) return
    last = at
    ping()
  }
}

/** Harakatni kuzatishni boshlaydi; qaytgan funksiya to'xtatadi. */
export function startPresence(ping: () => void): () => void {
  const onActivity = throttledPing(ping)
  const listener = () => {
    if (document.visibilityState === "visible") onActivity()
  }
  for (const name of EVENTS) window.addEventListener(name, listener, { passive: true, capture: true })
  return () => {
    for (const name of EVENTS) window.removeEventListener(name, listener, { capture: true })
  }
}
