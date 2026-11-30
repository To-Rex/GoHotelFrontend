import { useCallback, useEffect, useRef, useState } from "react"

import { tr } from "@/i18n"
import { apiErrorMessage } from "@/lib/apiError"

import { sendLookup } from "../api/emehmon"
import type { EmehmonForm } from "./emehmon"
import {
  autoLookupPaused,
  cachedLookup,
  lookupKey,
  lookupPersonOnce,
  passportReady,
  type LookupResult,
} from "./lookup"

/* Pasport raqami va tug'ilgan sana to'liq kiritilganda rasmiy bazadan
   O'ZI tekshiradi — ehtiyotkorlik bilan (lib/lookup.ts): yozish to'xtagach,
   har kalit uchun bir marta, keshda bo'lsa tarmoqsiz. */

export type LookupStatus = "idle" | "loading" | "found" | "missed" | "paused"

interface Args {
  /** Avtomatik tekshirish kerakmi (shakl allaqachon to'liq bo'lsa — yo'q) */
  enabled: boolean
  citizenId: number | null
  passport: string
  birthDate: string | null
  local: boolean
  onFound: (person: Partial<EmehmonForm>, key: string) => void
}

/** Mahalliy hujjat formati aniq — tezroq; chet el hujjatining uzunligi
 *  noma'lum, shuning uchun yozish to'xtashi uzoqroq kutiladi. */
const DELAY_LOCAL_MS = 600
const DELAY_FOREIGN_MS = 1800

export function useAutoLookup({ enabled, citizenId, passport, birthDate, local, onFound }: Args) {
  const [status, setStatus] = useState<LookupStatus>("idle")
  const [message, setMessage] = useState<string | null>(null)
  const key = lookupKey(citizenId, passport, birthDate)
  const ready = !!key && passportReady(passport, local)
  const keyRef = useRef<string | null>(key)
  keyRef.current = key
  const onFoundRef = useRef(onFound)
  onFoundRef.current = onFound
  /** Rasmiy ma'lumot qaysi kalit uchun shaklga qo'yilgan */
  const applied = useRef<string | null>(null)

  const settle = useCallback((forKey: string, result: LookupResult | null) => {
    if (keyRef.current !== forKey) return // javob kelguncha maydon o'zgargan
    if (result === null) {
      setStatus("paused")
      setMessage(tr("Avtomatik tekshirish vaqtincha to'xtatilgan — kerak bo'lsa «Bazadan tekshirish»ni bosing"))
    } else if (result.found && result.person) {
      setStatus("found")
      setMessage(null)
      if (applied.current !== forKey) {
        applied.current = forKey
        onFoundRef.current(result.person, forKey)
      }
    } else if (result.refused) {
      setStatus("paused")
      setMessage(result.error || null)
    } else {
      setStatus("missed")
      setMessage(result.error || tr("Topilmadi"))
    }
  }, [])

  useEffect(() => {
    // Maydon o'zgardi — avval qo'yilgan rasmiy ma'lumot endi boshqa kalitga
    // tegishli; o'sha kalitga qaytilsa (keshdan) qayta qo'yiladi
    if (applied.current && applied.current !== key) applied.current = null
    if (!key || !ready) {
      setStatus("idle")
      setMessage(null)
      return
    }
    const known = cachedLookup(key)
    if (known) {
      // Avval olingan javob — tarmoqsiz. Topilgani shakl to'liq bo'lsa ham
      // qo'yilmaydi (`enabled` yo'q): xodim tuzatgani ustiga yozilmasin
      if (known.found && !enabled && applied.current !== key) {
        setStatus("idle")
        return
      }
      settle(key, known)
      return
    }
    if (!enabled) {
      setStatus("idle")
      setMessage(null)
      return
    }
    if (autoLookupPaused()) {
      settle(key, null)
      return
    }
    setStatus("idle")
    setMessage(null)
    const [citizen, pass, birth] = key.split("|")
    const timer = window.setTimeout(() => {
      if (keyRef.current !== key) return
      setStatus("loading")
      lookupPersonOnce(sendLookup, { citizenId: Number(citizen), passport: pass, birthDate: birth }, { auto: true })
        .then((result) => settle(key, result))
        .catch((error) => {
          if (keyRef.current !== key) return
          setStatus("missed")
          setMessage(apiErrorMessage(error))
        })
    }, local ? DELAY_LOCAL_MS : DELAY_FOREIGN_MS)
    return () => window.clearTimeout(timer)
  }, [key, ready, enabled, local, settle])

  /** Xodim tugmani bosdi — "topilmadi" keshi chetlab o'tiladi. */
  const check = useCallback(async () => {
    const current = keyRef.current
    if (!current) return
    const [citizen, pass, birth] = current.split("|")
    setStatus("loading")
    setMessage(null)
    try {
      // Topilgan natija qayta qo'yilsin (xodim ataylab so'radi)
      applied.current = null
      const result = await lookupPersonOnce(
        sendLookup,
        { citizenId: Number(citizen), passport: pass, birthDate: birth },
        { auto: false, force: true }
      )
      settle(current, result)
    } catch (error) {
      if (keyRef.current !== current) return
      setStatus("missed")
      setMessage(apiErrorMessage(error))
    }
  }, [settle])

  return { status, message, check, canCheck: !!key, key }
}
