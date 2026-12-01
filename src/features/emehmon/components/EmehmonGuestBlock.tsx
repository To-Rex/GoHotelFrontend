import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AlertTriangle, CheckCircle2, ChevronDown, IdCard, Loader2, ScanSearch, XCircle } from "lucide-react"

import { tr } from "@/i18n"
import { cn } from "@/lib/utils"

import { useEmehmonConfig, useEmehmonDictionary, useEmehmonDictionaryDefault, useEmehmonProfile } from "../api/emehmon"
import {
  draftReady,
  dropOfficial,
  needsLookup,
  startDraft,
  syncDraft,
  withTypeDefaults,
  type GuestSource,
} from "../lib/booking"
import {
  applyLookup,
  citizenFromCode,
  isLocal,
  personProblems,
  sexFromPinfl,
  sortCountries,
  withCitizen,
  type DictItem,
  type EmehmonForm,
  type Sex,
} from "../lib/emehmon"
import { lookupKey, normalizePassport } from "../lib/lookup"
import { useAutoLookup } from "../lib/useAutoLookup"

/* Yangi bandlov oynasidagi E-mehmon bloki — bitta mehmon uchun.

   Xodim mehmonni IKKI MARTA kiritmasligi uchun: mehmon formasidagi pasport
   raqami va tug'ilgan sana to'liq kiritilishi bilan qolgani rasmiy bazadan
   o'zi to'ladi (ehtiyotkorlik bilan — lib/lookup.ts), yetishmagani shu
   yerning o'zida to'ldiriladi. Shakl bron bilan birga saqlanadi va mehmon
   kirganda E-mehmon'ga yuboriladi.

   Ikki rejim:
   * `source` — mehmon hozir kiritilmoqda: pasport, sana, fuqarolik va ism
     mehmon formasidan olinadi (bu yerda takrorlanmaydi);
   * `guestId` — bazadagi mehmon tanlangan: ma'lum ma'lumot serverdan keladi
     (mehmon kartasi + avvalgi ro'yxatlari), to'liq bo'lsa blok yig'iq turadi. */

const FIELD =
  "h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-sm text-gray-900 outline-none transition-colors focus:border-primary-500 disabled:bg-gray-50"

interface Props {
  /** Bazadagi mehmon (tanlangan) */
  guestId?: string | null
  /** Hozir kiritilayotgan mehmon formasi qiymatlari */
  source?: GuestSource
  value: EmehmonForm | undefined
  onChange: (next: EmehmonForm) => void
  /** Rasmiy bazadan ma'lumot keldi — mehmon formasini (familiya, ism, JSHSHIR)
   *  to'ldirish uchun. `null` — rasmiy ma'lumot bekor bo'ldi (pasport yoki
   *  tug'ilgan sana o'zgardi): o'zi to'ldirilgan qiymatlar olib tashlanadi */
  onOfficial?: (person: Partial<EmehmonForm> | null) => void
  className?: string
}

export function EmehmonGuestBlock({ guestId, source, value, onChange, onOfficial, className }: Props) {
  const { data: cfg } = useEmehmonConfig()
  const { data: countriesRaw } = useEmehmonDictionary("countries")
  const { data: visitTypes } = useEmehmonDictionary("visit-types")
  const { data: guestTypes } = useEmehmonDictionary("guest-types")
  const countries = useMemo(() => sortCountries(countriesRaw ?? []), [countriesRaw])
  const { data: profile, isLoading: profileLoading, isError: profileFailed } = useEmehmonProfile(guestId, !source)

  // Standart tashrif maqsadi va mehmon turi: sozlamada tanlangani, bo'lmasa
  // ma'lumotnomadagi «Mehmon» / «Boshqa» (server nom bo'yicha topadi)
  const visitDefault = useEmehmonDictionaryDefault("visit-types")
  const guestDefault = useEmehmonDictionaryDefault("guest-types")
  const typeDefaults = useMemo(
    () => ({
      visitTypeId: cfg?.default_visit_type_id ?? visitDefault,
      guestTypeId: cfg?.default_guest_type_id ?? guestDefault,
    }),
    [cfg?.default_visit_type_id, cfg?.default_guest_type_id, visitDefault, guestDefault]
  )
  const defaults = useMemo(() => startDraft(typeDefaults), [typeDefaults])
  const form = value ?? defaults
  /** Xodim tashrif maqsadi / mehmon turini o'zi o'zgartirdi — standart qayta qo'yilmaydi */
  const typesTouched = useRef<{ visit?: boolean; guest?: boolean }>({})
  /** Rasmiy bazadan oxirgi kelgan ma'lumot (bekor bo'lganda nimani olib tashlashni bilish uchun) */
  const given = useRef<Partial<EmehmonForm> | null>(null)
  const onOfficialRef = useRef(onOfficial)
  onOfficialRef.current = onOfficial
  /** Rasmiy ma'lumot qaysi kalit (fuqarolik|pasport|sana) uchun shaklda turibdi */
  const [officialKey, setOfficialKey] = useState<string | null>(null)
  const [open, setOpen] = useState<boolean | null>(null)
  const [more, setMore] = useState(false)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  // Bazadagi mehmon: ma'lum ma'lumot bir marta shaklga qo'yiladi
  const seeded = useRef<string | null>(null)
  useEffect(() => {
    if (source || !guestId || seeded.current === guestId) return
    if (!profile) {
      // Ma'lum ma'lumot yuklanmadi — bo'sh shakl bilan davom etiladi (blok osilib qolmasin)
      if (profileFailed && !value) {
        seeded.current = guestId
        onChangeRef.current(defaults)
      }
      return
    }
    if (value) {
      seeded.current = guestId // shakl allaqachon bor (masalan hozirgina yaratilgan hamroh)
      return
    }
    seeded.current = guestId
    const seededForm = withTypeDefaults({ ...defaults, ...profile.form }, typeDefaults)
    onChangeRef.current(seededForm)
    if (profile.known) setOfficialKey(lookupKey(seededForm.citizen_id, seededForm.passport_number, seededForm.birth_date))
  }, [source, guestId, profile, profileFailed, value, defaults, typeDefaults])

  // Ma'lumotnoma shakldan KEYIN yuklandi — bo'sh turgan tashrif maqsadi va
  // mehmon turi standart qiymatni oladi (xodim o'zi o'zgartirganiga tegilmaydi)
  useEffect(() => {
    if (!value) return
    const next = withTypeDefaults(value, typeDefaults, typesTouched.current)
    if (next !== value) onChangeRef.current(next)
  }, [value, typeDefaults])

  // Kartadagi fuqarolik (ISO kodi) ma'lumotnoma kelgach id'ga aylanadi
  const citizenResolved = useRef<string | null>(null)
  useEffect(() => {
    if (source || !guestId || !profile || !value || countries.length === 0) return
    if (citizenResolved.current === guestId) return
    citizenResolved.current = guestId
    if (value.citizen_id) return
    const id = citizenFromCode(profile.citizen_code, countries)
    if (id) onChangeRef.current(withCitizen(value, id))
  }, [source, guestId, profile, value, countries])

  // Yangi mehmon: mehmon formasidagi qiymatlar shaklga ko'chadi
  useEffect(() => {
    if (!source) return
    const next = syncDraft(form, source, countries, officialKey)
    if (next !== form || !value) onChangeRef.current(next)
  }, [source, form, value, countries, officialKey])

  // Pasport yoki sana o'zgardi — avvalgi rasmiy ma'lumot boshqa odamniki bo'lishi mumkin
  const key = lookupKey(form.citizen_id, form.passport_number, form.birth_date)
  useEffect(() => {
    if (!officialKey || officialKey === key) return
    setOfficialKey(null)
    const previous = given.current
    given.current = null
    if (value) {
      const cleared = dropOfficial(value, previous)
      if (cleared !== value) onChangeRef.current(cleared)
    }
    // Mehmon formasiga o'zimiz qo'ygan ism va JSHSHIR ham avvalgi odamniki
    if (previous) onOfficialRef.current?.(null)
  }, [officialKey, key, value])

  const local = isLocal(form.citizen_id)
  const ready = !source && guestId ? !!value : true
  const lookup = useAutoLookup({
    enabled: ready && needsLookup(form),
    citizenId: form.citizen_id,
    passport: form.passport_number,
    birthDate: form.birth_date,
    local,
    onFound: (person, forKey) => {
      setOfficialKey(forKey)
      given.current = person
      // Jins javobda bo'lmasa PINFL'dan aniqlanadi — `given`da ham tursin
      const next = applyLookup(value ?? form, person)
      if (!person.sex && next.sex) given.current = { ...person, sex: next.sex }
      onChangeRef.current(next)
      onOfficial?.(person)
    },
  })
  const foreign = !!form.citizen_id && !local
  const { data: visaTypes } = useEmehmonDictionary("visa-types", foreign && more)

  const patch = (p: Partial<EmehmonForm>) => onChange({ ...form, ...p })
  const problems = personProblems(form)
  const complete = draftReady(form)
  const expanded = open ?? !complete

  if (!source && guestId && (profileLoading || !value)) {
    return (
      <div className={cn("flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2 text-xs text-sky-700", className)}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {tr("E-mehmon ma'lumotlari yuklanmoqda...")}
      </div>
    )
  }

  const who = [form.surname, form.firstname].filter(Boolean).join(" ")

  return (
    <div className={cn("rounded-lg border border-sky-200 bg-sky-50/50", className)} data-emehmon-block={guestId || "new"}>
      <button
        type="button"
        onClick={() => setOpen(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        <IdCard className="h-4 w-4 flex-shrink-0 text-sky-600" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-gray-900">{tr("E-mehmon")}</span>
          <span className="block truncate text-[11px] text-gray-500">
            {complete
              ? [who, form.passport_number].filter(Boolean).join(" · ")
              : tr("Pasport raqami va tug'ilgan sana kiritilsa, qolgani bazadan to'ladi")}
          </span>
        </span>
        {lookup.status === "loading" ? (
          <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
            <Loader2 className="h-3 w-3 animate-spin" />
            {tr("Tekshirilmoqda")}
          </span>
        ) : complete ? (
          <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="h-3 w-3" />
            {tr("Tayyor")}
          </span>
        ) : (
          <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
            <AlertTriangle className="h-3 w-3" />
            {tr("To'liq emas")}
          </span>
        )}
        <ChevronDown className={cn("h-4 w-4 flex-shrink-0 text-gray-400 transition-transform", expanded && "rotate-180")} />
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-sky-200/70 px-3 pb-3 pt-2.5">
          {lookup.status === "found" && (
            <p className="flex items-start gap-1.5 text-[11px] text-emerald-700">
              <CheckCircle2 className="mt-0.5 h-3 w-3 flex-shrink-0" />
              {tr("Rasmiy bazadan topildi — ma'lumotlar to'ldirildi")}
            </p>
          )}
          {(lookup.status === "missed" || lookup.status === "paused") && lookup.message && (
            <p className={cn("flex items-start gap-1.5 text-[11px]", lookup.status === "missed" ? "text-red-600" : "text-amber-700")}>
              {lookup.status === "missed" ? <XCircle className="mt-0.5 h-3 w-3 flex-shrink-0" /> : <AlertTriangle className="mt-0.5 h-3 w-3 flex-shrink-0" />}
              {lookup.message}
            </p>
          )}

          {/* Bazadagi mehmon: qidiruv kalitlari shu yerda (kartasida bo'lmasa to'ldiriladi) */}
          {!source && (
            <div className="grid gap-2 sm:grid-cols-3">
              <Labeled label={tr("Fuqarolik")} required>
                <DictSelect items={countries} value={form.citizen_id} onChange={(v) => onChange(withCitizen(form, v))} />
              </Labeled>
              <Labeled label={tr("Pasport seriya va raqami")} required>
                <input
                  className={cn(FIELD, "font-mono uppercase")}
                  value={form.passport_number}
                  onChange={(e) => patch({ passport_number: normalizePassport(e.target.value) })}
                  placeholder="AB1234567"
                  spellCheck={false}
                />
              </Labeled>
              <Labeled label={tr("Tug'ilgan sana")} required>
                <input type="date" className={FIELD} value={form.birth_date ?? ""} onChange={(e) => patch({ birth_date: e.target.value || null })} />
              </Labeled>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <Labeled label={tr("Jinsi")} required>
              <select className={FIELD} value={form.sex ?? ""} onChange={(e) => patch({ sex: (e.target.value || null) as Sex | null })}>
                <option value="">{tr("Tanlang")}</option>
                <option value="M">{tr("Erkak")}</option>
                <option value="W">{tr("Ayol")}</option>
              </select>
            </Labeled>
            <Labeled label={tr("Pasport berilgan sana")} required>
              <input type="date" className={FIELD} value={form.passport_date ?? ""} onChange={(e) => patch({ passport_date: e.target.value || null })} />
            </Labeled>
            {foreign ? (
              <Labeled label={tr("Chegara xizmati identifikatori")} required hint={tr("«Bazadan tekshirish» to'ldiradi")}>
                <input className={cn(FIELD, "font-mono")} value={form.person_id} onChange={(e) => patch({ person_id: e.target.value.trim() })} />
              </Labeled>
            ) : (
              <Labeled label={tr("PINFL")} hint={tr("Bo'sh qolsa E-mehmon o'zi topadi")}>
                <input
                  className={cn(FIELD, "font-mono")}
                  inputMode="numeric"
                  value={form.pinfl}
                  onChange={(e) => {
                    const pinfl = e.target.value.replace(/\D/g, "").slice(0, 14)
                    // To'liq PINFL kiritildi — jins undan ma'lum (bo'sh bo'lsa qo'yiladi)
                    patch({ pinfl, sex: form.sex ?? sexFromPinfl(pinfl, form.birth_date) })
                  }}
                  placeholder="14 raqam"
                />
              </Labeled>
            )}
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => void lookup.check()}
                disabled={!lookup.canCheck || lookup.status === "loading"}
                title={tr("Pasport, tug'ilgan sana va fuqarolik bo'yicha rasmiy bazadan qidirish")}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-sky-300 bg-white px-2.5 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50"
              >
                {lookup.status === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
                {tr("Bazadan tekshirish")}
              </button>
            </div>
            <Labeled label={tr("Tashrif maqsadi")} required>
              <DictSelect
                items={visitTypes}
                value={form.visit_type_id}
                onChange={(v) => {
                  typesTouched.current.visit = true
                  patch({ visit_type_id: v })
                }}
              />
            </Labeled>
            <Labeled label={tr("Mehmon turi")} required>
              <DictSelect
                items={guestTypes}
                value={form.guest_type_id}
                onChange={(v) => {
                  typesTouched.current.guest = true
                  patch({ guest_type_id: v })
                }}
              />
            </Labeled>
          </div>

          <button
            type="button"
            onClick={() => setMore((x) => !x)}
            className="flex items-center gap-1 text-[11px] font-semibold text-gray-600 hover:text-gray-900"
          >
            <ChevronDown className={cn("h-3 w-3 transition-transform", more ? "" : "-rotate-90")} />
            {foreign ? tr("Qo'shimcha: lotincha yozilish va viza") : tr("Qo'shimcha: lotincha yozilish")}
          </button>
          {more && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Labeled label={tr("Familiya (lotincha)")}>
                <input className={cn(FIELD, "uppercase")} value={form.surname} disabled={!!source && officialKey !== key} onChange={(e) => patch({ surname: e.target.value.toUpperCase() })} spellCheck={false} />
              </Labeled>
              <Labeled label={tr("Ism (lotincha)")}>
                <input className={cn(FIELD, "uppercase")} value={form.firstname} disabled={!!source && officialKey !== key} onChange={(e) => patch({ firstname: e.target.value.toUpperCase() })} spellCheck={false} />
              </Labeled>
              <Labeled label={tr("Otasining ismi")}>
                <input className={cn(FIELD, "uppercase")} value={form.lastname} onChange={(e) => patch({ lastname: e.target.value.toUpperCase() })} spellCheck={false} />
              </Labeled>
              <Labeled label={tr("Pasportni kim bergan")}>
                <input className={FIELD} value={form.passport_issued_by} onChange={(e) => patch({ passport_issued_by: e.target.value })} />
              </Labeled>
              {foreign && (
                <>
                  <Labeled label={tr("Viza turi")}>
                    <DictSelect items={visaTypes} value={form.visa_type_id} onChange={(v) => patch({ visa_type_id: v })} empty={tr("Vizasiz")} />
                  </Labeled>
                  <Labeled label={tr("Viza raqami")}>
                    <input className={cn(FIELD, "font-mono")} value={form.visa_number} onChange={(e) => patch({ visa_number: e.target.value })} />
                  </Labeled>
                  <Labeled label={tr("Viza boshlanishi")}>
                    <input type="date" className={FIELD} value={form.visa_from ?? ""} onChange={(e) => patch({ visa_from: e.target.value || null })} />
                  </Labeled>
                  <Labeled label={tr("Viza tugashi")}>
                    <input type="date" className={FIELD} value={form.visa_to ?? ""} onChange={(e) => patch({ visa_to: e.target.value || null })} />
                  </Labeled>
                </>
              )}
              {!!source && officialKey !== key && (
                <p className="text-[11px] leading-snug text-gray-500 sm:col-span-2">
                  {tr("Lotincha familiya va ism mehmon formasidan olinadi; rasmiy bazadan topilsa — pasportdagi yozilish ishlatiladi.")}
                </p>
              )}
            </div>
          )}

          {problems.length > 0 ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-800">
              <span className="font-semibold">{tr("Yetishmaydi:")}</span> {problems.map((p) => tr(p)).join(" · ")}
              <span className="mt-0.5 block text-amber-700">
                {tr("Bron baribir saqlanadi — yetishmaganini mehmon kirgach E-mehmon navbatida to'ldirish mumkin.")}
              </span>
            </p>
          ) : (
            <p className="text-[11px] leading-snug text-emerald-700">
              {cfg?.auto_register === false
                ? tr("Shakl tayyor — mehmon kirgach E-mehmon oynasida bir bosishda yuboriladi.")
                : tr("Shakl tayyor — mehmon kirishi rasmiylashganda E-mehmon'ga o'zi yuboriladi.")}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** Tanlangan qiymat ro'yxatda bo'lmasa ham (ma'lumotnoma hali yuklanmagan)
 *  tanlov yo'qolib qolmasin. */
function DictSelect({
  items,
  value,
  onChange,
  empty,
}: {
  items: DictItem[] | undefined
  value: number | null
  onChange: (value: number | null) => void
  empty?: string
}) {
  const list = items ?? []
  const known = value == null || list.some((item) => item.id === value)
  return (
    <select className={FIELD} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{empty ?? tr("Tanlang")}</option>
      {!known && <option value={value ?? ""}>#{value}</option>}
      {list.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </select>
  )
}

function Labeled({
  label,
  hint,
  required,
  children,
}: {
  label: string
  hint?: string
  required?: boolean
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-gray-600">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {children}
      {hint && <span className="mt-0.5 block text-[10px] leading-snug text-gray-400">{hint}</span>}
    </label>
  )
}

/** Bron oynasidagi E-mehmon kaliti (switch). */
export function EmehmonSwitch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2">
      <IdCard className="h-4 w-4 flex-shrink-0 text-sky-600" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-gray-900">{tr("E-mehmon — davlat ro'yxati")}</p>
        <p className="text-[11px] leading-snug text-gray-500">
          {checked
            ? tr("Mehmon bir marta kiritiladi: ma'lumot bazadan to'ladi va kirganda E-mehmon'ga yuboriladi")
            : tr("O'chirilgan — bu bron uchun E-mehmon ma'lumoti so'ralmaydi")}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={tr("E-mehmon — davlat ro'yxati")}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6 w-11 flex-shrink-0 rounded-full transition-colors",
          checked ? "bg-sky-600" : "bg-gray-300"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left]",
            checked ? "left-[22px]" : "left-0.5"
          )}
        />
      </button>
    </div>
  )
}
