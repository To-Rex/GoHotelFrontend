import { useEffect, useMemo, useState } from "react"
import { Navigate, useLocation } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2, Loader2, PlugZap, ShieldAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import { tr } from "@/i18n"
import { apiErrorMessage } from "@/lib/apiError"
import { cn } from "@/lib/utils"
import { useAuthStore } from "@/store/auth"

import { decideConsent, previewConsent } from "../api/mcp"
import { authorizeParams, forgetAuthorize, isKnownHost, rememberAuthorize } from "../lib/authorize"

/* Rozilik sahifasi: AI ilova (Claude, ChatGPT...) xodim hisobiga ulanishni
   so'raydi. Xodim tizimga kirgan bo'lishi shart — ilova uning nomidan va
   faqat uning ruxsatlari doirasida ishlaydi.

   Sahifa boshqa sayt ichida (iframe) ochilsa hech narsa ko'rsatilmaydi:
   aks holda begona sahifa "Ruxsat berish" tugmasini aldab bostirishi
   mumkin edi. */

const Shell = ({ children }: { children: React.ReactNode }) => (
  <div className="flex min-h-dvh items-center justify-center bg-zinc-50 p-4">
    <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">{children}</div>
  </div>
)

const Problem = ({ title, text }: { title: string; text: string }) => (
  <Shell>
    <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
      <ShieldAlert className="h-6 w-6" />
    </span>
    <h1 className="mt-4 text-xl font-bold tracking-tight text-zinc-900">{title}</h1>
    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-600">{text}</p>
  </Shell>
)

export const OAuthAuthorizePage = () => {
  const { isAuthenticated, user } = useAuthStore()
  const { search } = useLocation()
  const params = useMemo(() => authorizeParams(search), [search])
  const framed = window.self !== window.top

  const [write, setWrite] = useState(false)
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null)
  const [error, setError] = useState<string | null>(null)

  const ready = isAuthenticated && !framed
  const { data: info, isLoading, error: loadError } = useQuery({
    queryKey: ["mcpConsent", search],
    enabled: ready,
    queryFn: () => previewConsent(params),
    retry: false,
  })

  useEffect(() => {
    if (ready) forgetAuthorize()
  }, [ready])

  if (framed) {
    return <Problem title={tr("Sahifa ochilmadi")} text={tr("Xavfsizlik uchun bu sahifa boshqa sayt ichida ochilmaydi.")} />
  }
  if (!isAuthenticated) {
    // Kirgandan keyin shu so'rovga qaytadi (LandingRedirect)
    rememberAuthorize(search)
    return <Navigate to="/login" replace />
  }
  if (isLoading) {
    return (
      <Shell>
        <div className="flex justify-center py-10 text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      </Shell>
    )
  }
  if (loadError || !info) {
    return <Problem title={tr("Ulanib bo'lmadi")} text={apiErrorMessage(loadError)} />
  }
  if (!info.staff) {
    return (
      <Problem
        title={tr("Ulanib bo'lmadi")}
        text={tr("AI ilovani faqat mehmonxona xodimi yoki administratori o'z hisobiga ulay oladi.")}
      />
    )
  }
  if (!info.enabled) {
    return (
      <Problem
        title={tr("AI ilovalarni ulash yoqilmagan")}
        text={tr("Bu filialda AI ilovalarni ulash yoqilmagan. Yoqish uchun sozlovchiga murojaat qiling (Sozlamalar → AI yordamchi).")}
      />
    )
  }

  const decide = async (approve: boolean) => {
    setError(null)
    setBusy(approve ? "approve" : "deny")
    try {
      window.location.assign(await decideConsent(params, approve ? { write: write && info.write } : null))
    } catch (e) {
      setError(apiErrorMessage(e))
      setBusy(null)
    }
  }

  const choices = [
    {
      key: false,
      title: tr("Faqat ko'rish"),
      text: tr("Ilova ma'lumotlarni o'qiydi: bronlar, xonalar, to'lovlar, hisobotlar. Hech narsani o'zgartira olmaydi."),
    },
    ...(info.write
      ? [
          {
            key: true,
            title: tr("Ko'rish va o'zgartirish"),
            text: tr("Ilova sizning nomingizdan bron yaratishi, to'lov qabul qilishi, xarajat yozishi va boshqa amallarni bajara oladi. Ma'lumotni o'chira olmaydi."),
          },
        ]
      : []),
  ]

  return (
    <Shell>
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
        <PlugZap className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-xl font-bold tracking-tight text-zinc-900">{tr("AI ilovani ulash")}</h1>
      <p className="mt-2 text-sm leading-relaxed text-zinc-600">
        {tr("«{{app}}» ilovasi GoHotel hisobingizga ulanishni so'ramoqda.", { app: info.client_name })}
      </p>

      <dl className="mt-4 space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm">
        {[
          [tr("Ilova"), info.client_name],
          // Nomni ilovaning o'zi aytadi — kimligini qaytish manzili ko'rsatadi
          [tr("Qaytish manzili"), info.redirect_host],
          [tr("Hisob"), `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim() || user?.username || "—"],
          [tr("Mehmonxona"), [user?.hotel_name, user?.branch_name].filter(Boolean).join(" · ") || "—"],
        ].map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3">
            <dt className="flex-shrink-0 text-xs text-zinc-500">{label}</dt>
            <dd className="min-w-0 break-all text-right font-medium text-zinc-900">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 space-y-2" role="radiogroup" aria-label={tr("Ilovaga nima ruxsat beriladi")}>
        {choices.map((choice) => (
          <button
            key={String(choice.key)}
            type="button"
            role="radio"
            aria-checked={write === choice.key}
            onClick={() => setWrite(choice.key)}
            className={cn(
              "relative w-full rounded-xl border p-3 text-left transition-all",
              write === choice.key
                ? "border-primary-400 bg-primary-50/40 ring-2 ring-primary-400/30"
                : "border-zinc-200 hover:border-primary-200 hover:bg-zinc-50"
            )}
          >
            {write === choice.key && <CheckCircle2 className="absolute right-3 top-3 h-4 w-4 text-primary-600" />}
            <p className="pr-6 text-sm font-semibold text-zinc-900">{choice.title}</p>
            <p className="mt-1 text-xs leading-snug text-zinc-600">{choice.text}</p>
          </button>
        ))}
      </div>

      <ul className="mt-4 list-disc space-y-1 pl-4 text-xs leading-relaxed text-zinc-500">
        <li>{tr("Ilova faqat sizning ruxsatlaringiz doirasida ishlaydi.")}</li>
        <li>{tr("Pasport va boshqa shaxsiy hujjat ma'lumotlari ilovaga berilmaydi.")}</li>
        <li>{tr("Ulanishni istalgan vaqtda «Profil» sahifasida uzishingiz mumkin.")}</li>
      </ul>
      {!isKnownHost(info.redirect_host) && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {tr("Diqqat: bu ilova notanish manzilga qaytadi ({{host}}). Claude va ChatGPT bunday manzil ishlatmaydi — ilovaga to'liq ishonmasangiz rad eting.", { host: info.redirect_host })}
        </p>
      )}
      <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        {tr("Faqat ulanishni o'zingiz boshlagan bo'lsangiz ruxsat bering. Havolani boshqa kishi yuborgan bo'lsa — rad eting.")}
      </p>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="mt-5 flex gap-2">
        <Button type="button" variant="outline" className="flex-1" disabled={busy !== null} onClick={() => decide(false)}>
          {busy === "deny" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {tr("Rad etish")}
        </Button>
        <Button type="button" className="flex-1" disabled={busy !== null} onClick={() => decide(true)}>
          {busy === "approve" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {tr("Ruxsat berish")}
        </Button>
      </div>
    </Shell>
  )
}
