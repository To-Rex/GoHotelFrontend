import {
  citizenFromCode,
  emptyForm,
  isLocal,
  nationalityCode,
  personProblems,
  titleName,
  withCitizen,
  type DictItem,
  type EmehmonForm,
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
export function dropOfficial(form: EmehmonForm): EmehmonForm {
  const blank = emptyForm()
  const next = { ...form, pinfl: "" }
  for (const field of OFFICIAL_FIELDS) {
    ;(next as unknown as Record<string, unknown>)[field] = blank[field]
  }
  return sameForm(next, form) ? form : next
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

/** Rasmiy bazadan kelgan ma'lumot bilan mehmon FORMASINING bo'sh maydonlari
 *  uchun qiymatlar (xodim yozgani ustiga yozilmaydi). */
export function guestFormPatch(
  person: Partial<EmehmonForm>,
  current: { firstName: string; lastName: string; idNumber: string }
): { firstName?: string; lastName?: string; idNumber?: string } {
  const patch: { firstName?: string; lastName?: string; idNumber?: string } = {}
  if (!current.firstName.trim() && person.firstname) patch.firstName = titleName(person.firstname)
  if (!current.lastName.trim() && person.surname) patch.lastName = titleName(person.surname)
  if (!current.idNumber.trim() && person.pinfl) patch.idNumber = person.pinfl
  return patch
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
