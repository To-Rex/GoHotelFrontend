import {
  citizenFromCode,
  emptyForm,
  isLocal,
  nationalityCode,
  personProblems,
  sexFromPinfl,
  titleName,
  withCitizen,
  type DictItem,
  type EmehmonForm,
  type Sex,
} from "./emehmon"
import { lookupKey, normalizePassport, validBirthDate } from "./lookup"

/* Yangi bandlov oynasidagi E-mehmon shakli (qoralama) — sof qoidalar.

   Xodim mehmonni bir marta kiritadi: mehmon formasidagi maydonlar (ism,
   pasport, tug'ilgan sana, fuqarolik) shaklga o'zi ko'chadi, qolganini
   «Bazadan tekshirish» to'ldiradi. Shakl bron bilan birga saqlanadi va
   mehmon kirganda E-mehmon'ga yuboriladi. */

/** Mehmon formasidan olinadigan qiymatlar (yangi mehmon kiritilayotganda). */
export interface GuestSource {
  firstName: string
  lastName: string
  passport: string
  birthDate: string
  nationality: string
  nationalityOther: string
  /** "Shaxsiy raqam/JSHSHIR" maydoni — 14 raqam bo'lsa PINFL */
  idNumber: string
  /** Hujjat skaneri o'qigan jins (MRZ) — bo'lsa shaklda o'zi tanlanadi */
  sex?: Sex | null
}

/** Rasmiy bazadan keladigan, boshqa odamga tegishli bo'lib qolishi mumkin
 *  bo'lgan maydonlar: pasport yoki tug'ilgan sana o'zgarsa tozalanadi. */
const OFFICIAL_FIELDS = [
  "lastname",
  "passport_date",
  "passport_issued_by",
  "person_id",
  "visa_type_id",
  "visa_number",
  "visa_from",
  "visa_to",
  "visa_issued_by",
  "kpp_number",
  "kpp_date",
] as const

const sameForm = (a: EmehmonForm, b: EmehmonForm) =>
  (Object.keys(a) as Array<keyof EmehmonForm>).every((key) =>
    key === "children" ? a.children === b.children : a[key] === b[key]
  )

/** Boshlang'ich qoralama: sozlamadagi standart tashrif maqsadi va mehmon turi. */
export function startDraft(defaults: { visitTypeId: number | null; guestTypeId: number | null }): EmehmonForm {
  return { ...emptyForm(), visit_type_id: defaults.visitTypeId, guest_type_id: defaults.guestTypeId }
}

/** Rasmiy bazadan kelgan maydonlarni tozalaydi: pasport yoki tug'ilgan sana
 *  o'zgardi — avvalgi javob boshqa odamga tegishli bo'lib qolishi mumkin. */
export function dropOfficial(form: EmehmonForm, given?: Partial<EmehmonForm> | null): EmehmonForm {
  const blank = emptyForm()
  const next = { ...form, pinfl: "" }
  for (const field of OFFICIAL_FIELDS) {
    ;(next as unknown as Record<string, unknown>)[field] = blank[field]
  }
  // Jins rasmiy javobdan olingan bo'lsa (`given`) — u ham avvalgi odamniki.
  // Xodim o'zi tanlagan jinsga tegilmaydi
  if (given?.sex && next.sex === given.sex) next.sex = null
  return sameForm(next, form) ? form : next
}

/** Tashrif maqsadi va mehmon turi bo'sh bo'lsa standart qiymat qo'yiladi
 *  (ma'lumotnoma shakldan keyin yuklangan holat). Xodim o'zi bo'shatgan
 *  maydon (`touched`) qayta to'ldirilmaydi. O'zgarish bo'lmasa O'SHA obyekt. */
export function withTypeDefaults(
  form: EmehmonForm,
  defaults: { visitTypeId: number | null; guestTypeId: number | null },
  touched: { visit?: boolean; guest?: boolean } = {}
): EmehmonForm {
  const visit = form.visit_type_id == null && !touched.visit ? defaults.visitTypeId : form.visit_type_id
  const guest = form.guest_type_id == null && !touched.guest ? defaults.guestTypeId : form.guest_type_id
  if (visit === form.visit_type_id && guest === form.guest_type_id) return form
  return { ...form, visit_type_id: visit, guest_type_id: guest }
}

/** Mehmon formasidagi qiymatlarni qoralamaga ko'chiradi.

    `officialKey` — rasmiy ma'lumot qaysi (fuqarolik|pasport|sana) uchun
    olingani: kalit o'sha bo'lsa ism-familiya rasmiy yozilishda qoladi, aks
    holda mehmon formasidan olinadi. O'zgarish bo'lmasa O'SHA obyekt qaytadi. */
export function syncDraft(
  form: EmehmonForm,
  source: GuestSource,
  countries: DictItem[],
  officialKey: string | null
): EmehmonForm {
  const citizenId = citizenFromCode(nationalityCode(source.nationality, source.nationalityOther), countries)
  let next: EmehmonForm = withCitizen(form, citizenId)
  const passport = normalizePassport(source.passport)
  const birthDate = validBirthDate(source.birthDate) ? source.birthDate : null
  const key = lookupKey(citizenId, passport, birthDate)
  const official = !!officialKey && officialKey === key
  const patch: Partial<EmehmonForm> = { passport_number: passport, birth_date: birthDate }
  if (!official) {
    patch.surname = source.lastName.trim().toUpperCase()
    patch.firstname = source.firstName.trim().toUpperCase()
  }
  // Mehmon formasidagi "Shaxsiy raqam/JSHSHIR" 14 raqam bo'lsa — bu PINFL
  const personal = source.idNumber.replace(/\D/g, "")
  if (isLocal(citizenId) && personal.length === 14 && personal === source.idNumber.trim()) {
    patch.pinfl = personal
  }
  next = { ...next, ...patch }
  // Jins: skaner o'qigan bo'lsa — o'sha, bo'lmasa PINFL'dan. Faqat BO'SH
  // maydonga — xodim tanlagani yoki rasmiy bazadan kelgani ustiga yozilmaydi
  if (!next.sex) {
    const sex = source.sex || sexFromPinfl(next.pinfl, next.birth_date)
    if (sex) next.sex = sex
  }
  return sameForm(next, form) ? form : next
}

/** Rasmiy bazadan nimalar kerak: mahalliy fuqaroda jinsi va pasport sanasi,
 *  chet ellikda Chegara xizmati identifikatori. Hammasi bor bo'lsa so'rov
 *  yuborilmaydi (limit tejaladi). */
export function needsLookup(form: EmehmonForm): boolean {
  if (!form.citizen_id) return false
  return isLocal(form.citizen_id) ? !form.sex || !form.passport_date : !form.person_id.trim()
}

/** Qoralama tayyormi (mehmon kirganda o'zi yuborilishi uchun). */
export const draftReady = (form: EmehmonForm | undefined) => !!form && personProblems(form).length === 0

/** Mehmon formasining rasmiy ma'lumot bilan to'ladigan maydonlari. */
export interface GuestFormNames {
  firstName: string
  lastName: string
  idNumber: string
}
export type GuestFormFill = Partial<GuestFormNames>

/** Rasmiy bazadan kelgan ma'lumot → mehmon FORMASI (familiya, ism, JSHSHIR).

    * maydon BO'SH bo'lsa — to'ldiriladi;
    * maydonda avval O'ZIMIZ qo'ygan qiymat turgan bo'lsa (`filled`) —
      yangisi bilan almashtiriladi (pasport raqami tuzatildi, boshqa odam
      topildi);
    * xodim o'zi yozgan qiymat ustiga HECH QACHON yozilmaydi.

    `person = null` — rasmiy ma'lumot bekor bo'ldi (pasport yoki tug'ilgan
    sana o'zgardi): o'zimiz qo'ygan, xodim tegmagan qiymatlar olib tashlanadi —
    avvalgi odamning ismi va JSHSHIRi yangi mehmonga o'tib qolmasin.

    Qaytadi: `patch` — formaga qo'yiladigan qiymatlar, `filled` — endi
    formada turgan "o'zimizniki" qiymatlar (keyingi chaqiruvga beriladi). */
export function guestFormPatch(
  person: Partial<EmehmonForm> | null,
  current: GuestFormNames,
  filled: GuestFormFill = {}
): { patch: GuestFormFill; filled: GuestFormFill } {
  const official: GuestFormFill = person
    ? {
        firstName: titleName(person.firstname) || undefined,
        lastName: titleName(person.surname) || undefined,
        idNumber: person.pinfl || undefined,
      }
    : {}
  const patch: GuestFormFill = {}
  const kept: GuestFormFill = {}
  for (const field of ["firstName", "lastName", "idNumber"] as const) {
    const now = current[field].trim()
    const mine = filled[field] !== undefined && now === filled[field]
    const wanted = official[field]
    if (person === null) {
      if (mine && now) patch[field] = ""
      continue
    }
    if (wanted && (!now || mine)) {
      if (now !== wanted) patch[field] = wanted
      kept[field] = wanted
    } else if (mine) {
      kept[field] = filled[field]
    }
  }
  return { patch, filled: kept }
}

/** Bron saqlanganda yuboriladigan qoralamalar: asosiy mehmon + hamrohlar.
 *  Shakli umuman to'ldirilmagan (pasport ham yo'q) mehmon qo'shilmaydi. */
export function draftItems(
  drafts: Record<string, EmehmonForm | undefined>,
  mainKey: string,
  mainGuestId: string | null | undefined,
  companionIds: string[]
): Array<{ guest_id: string; form: EmehmonForm }> {
  const items: Array<{ guest_id: string; form: EmehmonForm }> = []
  const add = (guestId: string | null | undefined, form: EmehmonForm | undefined) => {
    if (!guestId || !form || items.some((item) => item.guest_id === guestId)) return
    if (!form.passport_number && !form.surname && !form.firstname) return
    items.push({ guest_id: guestId, form })
  }
  add(mainGuestId, drafts[mainKey])
  for (const id of companionIds) add(id, drafts[id])
  return items
}
