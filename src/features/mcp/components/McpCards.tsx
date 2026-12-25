import { useState } from "react"
import { format } from "date-fns"
import { Check, Copy, Loader2, PlugZap, Unplug } from "lucide-react"

import { Button } from "@/components/ui/button"
import { tr } from "@/i18n"
import { apiErrorMessage } from "@/lib/apiError"

import {
  useMcpConnections,
  useMcpSettings,
  useRevokeMcpConnection,
  useSaveMcpSettings,
  type McpSettings,
} from "../api/mcp"

/* AI ilovalarni ulash (MCP).

   - Sozlamalar → "AI yordamchi": sozlovchi yoqadi va o'zgartirishga ruxsat
     beradi; mehmonxonadagi barcha ulanishlar shu yerda.
   - Profil: xodim manzilni oladi va o'z ulanishlarini ko'radi/uzadi.

   Yoqilmagan filialda Profil kartasi ko'rinmaydi. */

const when = (iso: string | null) => (iso ? format(new Date(iso), "dd.MM.yyyy HH:mm") : null)

function Address({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* brauzer ruxsat bermadi — manzil ekranda, qo'lda nusxalanadi */
    }
  }
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-3.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{tr("Ulanish manzili")}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-900">
          {url}
        </code>
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={copy}>
          {copied ? <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
          {copied ? tr("Nusxalandi") : tr("Nusxalash")}
        </Button>
      </div>
      <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-gray-600">
        <li>{tr("Claude, ChatGPT yoki boshqa AI ilovada maxsus ulanish (custom connector, MCP server) qo'shish bo'limini oching.")}</li>
        <li>{tr("Server manzili sifatida shu manzilni kiriting; kirish usuli — OAuth.")}</li>
        <li>{tr("GoHotel sahifasi ochiladi: tizimga kiring va ilovaga ruxsat bering.")}</li>
      </ol>
    </div>
  )
}

function Connections({ scope }: { scope: "mine" | "all" }) {
  const { data = [], isLoading } = useMcpConnections(scope)
  const revoke = useRevokeMcpConnection()
  const [error, setError] = useState<string | null>(null)

  const onRevoke = async (id: string) => {
    setError(null)
    try {
      await revoke.mutateAsync(id)
    } catch (e) {
      setError(apiErrorMessage(e))
    }
  }

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        {scope === "all" ? tr("Ulangan ilovalar (barcha xodimlar)") : tr("Mening ulangan ilovalarim")}
      </p>
      {isLoading ? (
        <p className="text-sm text-gray-400">{tr("Yuklanmoqda...")}</p>
      ) : data.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-5 text-center text-sm text-gray-400">
          {tr("Hali hech qanday ilova ulanmagan.")}
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
          {data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900">
                  <span className="truncate">{c.client_name}</span>
                  <span
                    className={
                      c.write
                        ? "rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700"
                        : "rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600"
                    }
                  >
                    {c.write ? tr("Ko'rish va o'zgartirish") : tr("Faqat ko'rish")}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-gray-500">
                  {scope === "all" && c.user_name ? `${c.user_name} · ` : ""}
                  {tr("ulangan: {{date}}", { date: when(c.created_at) ?? "—" })}
                  {" · "}
                  {c.last_used_at
                    ? tr("oxirgi marta: {{date}}", { date: when(c.last_used_at) ?? "—" })
                    : tr("hali ishlatilmagan")}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs text-red-600 hover:text-red-700"
                disabled={revoke.isPending}
                onClick={() => onRevoke(c.id)}
              >
                <Unplug className="mr-1 h-3.5 w-3.5" />
                {tr("Uzish")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  )
}

const INTRO = () =>
  tr("Xodim Claude, ChatGPT yoki boshqa AI ilovani o'z hisobiga ulaydi va tizim bilan o'sha ilova orqali ishlaydi. Ilova faqat shu xodimning ruxsatlari doirasida ishlaydi, ma'lumotni o'chira olmaydi, pasport ma'lumotlarini ko'rmaydi. Har bir xodim ulanishga o'zi rozilik beradi.")

/** Sozlamalar → "AI yordamchi" guruhi (faqat sozlovchi). */
export function McpSettingsCard() {
  const { data, isLoading } = useMcpSettings()
  const save = useSaveMcpSettings()
  const [error, setError] = useState<string | null>(null)

  const onSave = async (next: Pick<McpSettings, "enabled" | "write">) => {
    setError(null)
    try {
      await save.mutateAsync(next)
    } catch (e) {
      setError(apiErrorMessage(e))
    }
  }

  return (
    <section id="mcp" className="scroll-mt-4 overflow-hidden rounded-2xl border bg-white">
      <div className="flex items-start gap-3 border-b bg-gray-50/70 px-5 py-4">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
          <PlugZap className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-gray-900">{tr("AI ilovalarni ulash (MCP)")}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-gray-500">{INTRO()}</p>
        </div>
        <label className="flex flex-shrink-0 cursor-pointer items-center gap-2 text-sm font-medium text-gray-700">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[hsl(var(--primary))]"
            checked={!!data?.enabled}
            disabled={!data || save.isPending}
            onChange={(e) => void onSave({ enabled: e.target.checked, write: !!data?.write })}
          />
          {data?.enabled ? tr("Yoqilgan") : tr("O'chirilgan")}
        </label>
      </div>

      {isLoading || !data ? (
        <p className="p-5 text-sm text-gray-400">
          {isLoading ? tr("Yuklanmoqda...") : tr("Bu imkoniyat serverda hali mavjud emas.")}
        </p>
      ) : (
        <div className="space-y-4 p-5">
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3.5">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
              checked={data.write}
              disabled={!data.enabled || save.isPending}
              onChange={(e) => void onSave({ enabled: data.enabled, write: e.target.checked })}
            />
            <span>
              <span className="block text-sm font-semibold text-gray-900">{tr("O'zgartirishga ruxsat")}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-gray-600">
                {tr("Yoqilsa va xodim ulanishda o'zi tanlasa, AI ilova bron yaratishi, to'lov qabul qilishi, xarajat yozishi va boshqa amallarni bajara oladi. O'chiq bo'lsa — faqat ko'rish. Amalni xodim AI ilovaning o'zida tasdiqlaydi, har biri tarixga yoziladi.")}
              </span>
            </span>
          </label>
          <p className="flex items-center gap-2 text-xs text-gray-500">
            {save.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {tr("O'chirilsa, barcha ulanishlar darhol ishlamay qoladi. Sozlama shu filial uchun.")}
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Address url={data.url} />
          <Connections scope="all" />
        </div>
      )}
    </section>
  )
}

/** Profil sahifasi: manzil va ulanishlar (filialda yoqilgan bo'lsa). */
export function McpProfileCard() {
  const { data } = useMcpSettings()
  if (!data?.enabled) return null
  return (
    <div className="overflow-hidden rounded-2xl border bg-white">
      <div className="border-b bg-gray-50/70 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <PlugZap className="h-4 w-4 text-violet-600" />
          {tr("AI ilovalarni ulash (MCP)")}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-gray-500">
          {data.write
            ? tr("Claude, ChatGPT yoki boshqa AI ilovani o'z hisobingizga ulang: u sizning ruxsatlaringiz doirasida ma'lumotlarni ko'radi va (ulanishda tanlasangiz) amallarni bajaradi.")
            : tr("Claude, ChatGPT yoki boshqa AI ilovani o'z hisobingizga ulang: u sizning ruxsatlaringiz doirasida ma'lumotlarni ko'radi. O'zgartirish bu filialda yoqilmagan.")}
        </p>
      </div>
      <div className="space-y-4 p-4">
        <Address url={data.url} />
        <Connections scope={data.can_see_all ? "all" : "mine"} />
      </div>
    </div>
  )
}
