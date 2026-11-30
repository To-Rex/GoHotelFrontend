import { beforeEach, describe, expect, it, vi } from "vitest"

import { NATIONALITIES } from "@/features/guests/constants"

import { draftItems, draftReady, dropOfficial, guestFormPatch, needsLookup, startDraft, syncDraft, type GuestSource } from "./booking"
import { NATIONALITY_CODES, emptyForm, nationalityCode, needsRegistration, personProblems, titleName, type EmehmonForm } from "./emehmon"
import {
  autoLookupPaused,
  cachedLookup,
  lookupKey,
  lookupPersonOnce,
  passportReady,
  resetLookupState,
  validBirthDate,
  type LookupResult,
  type LookupSender,
} from "./lookup"
import { checkInOutcome } from "./store"

/* Yangi bandlov oynasidagi E-mehmon: mehmon bir marta kiritiladi, rasmiy
   bazadan EHTIYOTKORLIK bilan to'ldiriladi (limit), shakl bron bilan
   saqlanadi. */

const COUNTRIES = [
  { id: 173, name: "O'zbekiston", code: "UZB" },
  { id: 76, name: "Germaniya", code: "DEU" },
]

const source = (over: Partial<GuestSource> = {}): GuestSource => ({
  firstName: "Axror",
  lastName: "Nosirov",
  passport: "AB1234567",
  birthDate: "1987-08-16",
  nationality: "O'zbekiston",
  nationalityOther: "",
  idNumber: "",
  ...over,
})

const ready = (over: Partial<EmehmonForm> = {}): EmehmonForm => ({
  ...emptyForm(),
  surname: "NASIROV",
  firstname: "AXROR",
  citizen_id: 173,
  passport_number: "AB1234567",
  passport_date: "2018-07-18",
  birth_date: "1987-08-16",
  sex: "M",
  visit_type_id: 2,
  guest_type_id: 1,
  ...over,
})

describe("pasport raqami to'liq kiritilgandagina so'raladi", () => {
  it("mahalliy hujjat: aynan 2 harf + 7 raqam", () => {
    expect(passportReady("AB1234567", true)).toBe(true)
    expect(passportReady("ab 123-4567", true)).toBe(true) // bo'shliq va tire hisobga olinmaydi
    for (const partial of ["", "A", "AB", "AB12345", "AB123456", "AB12345678", "A12345678", "1234567AB"]) {
      expect(passportReady(partial, true)).toBe(false)
    }
  })

  it("chet el hujjati: kamida 6 belgi va yozish to'xtagan bo'lishi kerak", () => {
    expect(passportReady("C01X00T47", false)).toBe(true)
    expect(passportReady("C01X0", false)).toBe(false)
    // Uzunligi noma'lum — hali yozilayotgan bo'lsa so'ralmaydi
    expect(passportReady("C01X00T47", false, false)).toBe(false)
  })

  it("kalit — uchala maydon ham joyida bo'lsa", () => {
    expect(lookupKey(173, "ab 1234567", "1987-08-16")).toBe("173|AB1234567|1987-08-16")
    expect(lookupKey(null, "AB1234567", "1987-08-16")).toBeNull()
    expect(lookupKey(173, "", "1987-08-16")).toBeNull()
    expect(lookupKey(173, "AB1234567", "1987-08")).toBeNull()
    expect(lookupKey(173, "AB1234567", "")).toBeNull()
    expect(validBirthDate("1987-13-40")).toBe(false)
  })
})

describe("qidiruv keshi — bir xil pasport bir marta so'raladi", () => {
  const query = { citizenId: 173, passport: "AB1234567", birthDate: "1987-08-16" }
  const found: LookupResult = { found: true, person: { pinfl: "31234567890123", sex: "M" } }
  const missed: LookupResult = { found: false, error_code: "PERSON_NOT_FOUND_IN_MVD", error: "topilmadi" }

  beforeEach(() => resetLookupState())

  it("topilgan natija qayta so'ralmaydi; bir vaqtdagi so'rovlar bittaga birlashadi", async () => {
    const send = vi.fn<LookupSender>(async () => found)
    const [a, b] = await Promise.all([
      lookupPersonOnce(send, query, { auto: true }),
      lookupPersonOnce(send, { ...query, passport: "ab 1234567" }, { auto: true }),
    ])
    expect(a).toBe(found)
    expect(b).toBe(found)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]).toEqual([
      { passport_number: "AB1234567", birth_date: "1987-08-16", citizen_id: 173 },
      { auto: true, force: false },
    ])
    await lookupPersonOnce(send, query, { auto: true })
    await lookupPersonOnce(send, query, { force: true }) // topilgan — majburlab ham qayta so'ralmaydi
    expect(send).toHaveBeenCalledTimes(1)
    expect(cachedLookup(lookupKey(173, "AB1234567", "1987-08-16"))).toBe(found)
  })

  it("topilmagani ham eslab qolinadi; faqat xodim tugmani bossa qayta so'raladi", async () => {
    const send = vi.fn<LookupSender>(async () => missed)
    expect(await lookupPersonOnce(send, query, { auto: true })).toBe(missed)
    expect(await lookupPersonOnce(send, query, { auto: true })).toBe(missed)
    expect(send).toHaveBeenCalledTimes(1)
    await lookupPersonOnce(send, query, { force: true })
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][1]).toEqual({ auto: false, force: true })
  })

  it("server to'xtat desa avtomatik qidiruv o'chadi, qo'lda ishlaydi", async () => {
    const refused: LookupResult = { found: false, refused: true, error_code: "AUTO_LOOKUP_PAUSED", meta: { retry_after: 600 } }
    const send = vi.fn<LookupSender>(async () => refused)
    const now = 1_000_000
    expect(await lookupPersonOnce(send, query, { auto: true, nowMs: now })).toBe(refused)
    expect(autoLookupPaused(now + 599_000)).toBe(true)
    expect(autoLookupPaused(now + 601_000)).toBe(false)
    // Rad javobi keshlanmaydi; to'xtatilgan vaqtda avtomatik so'rov KETMAYDI
    expect(cachedLookup("173|AB1234567|1987-08-16")).toBeUndefined()
    const other = { ...query, passport: "AC7654321" }
    expect(await lookupPersonOnce(send, other, { auto: true, nowMs: now + 1000 })).toBeNull()
    expect(send).toHaveBeenCalledTimes(1)
    await lookupPersonOnce(send, other, { nowMs: now + 1000 }) // xodim o'zi bosdi
    expect(send).toHaveBeenCalledTimes(2)
    // Vaqt o'tgach avtomatik rejim qaytadi
    await lookupPersonOnce(send, { ...query, passport: "AD1112223" }, { auto: true, nowMs: now + 3_700_000 })
    expect(send).toHaveBeenCalledTimes(3)
  })

  it("to'liq bo'lmagan so'rov umuman ketmaydi", async () => {
    const send = vi.fn<LookupSender>(async () => found)
    expect(await lookupPersonOnce(send, { ...query, birthDate: "" }, { auto: true })).toBeNull()
    expect(await lookupPersonOnce(send, { ...query, passport: "" })).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })
})

describe("mehmon formasidan shaklga", () => {
  const start = () => startDraft({ visitTypeId: 2, guestTypeId: 1 })

  it("pasport, sana, fuqarolik va ism ko'chadi; standart qiymatlar turadi", () => {
    const form = syncDraft(start(), source({ passport: "ab 1234567" }), COUNTRIES, null)
    expect(form.passport_number).toBe("AB1234567")
    expect(form.birth_date).toBe("1987-08-16")
    expect(form.citizen_id).toBe(173)
    expect([form.surname, form.firstname]).toEqual(["NOSIROV", "AXROR"])
    expect([form.visit_type_id, form.guest_type_id]).toEqual([2, 1])
    // O'zgarish bo'lmasa — o'sha obyekt (ortiqcha qayta chizish yo'q)
    expect(syncDraft(form, source({ passport: "ab 1234567" }), COUNTRIES, null)).toBe(form)
  })

  it("chala sana ko'chmaydi; fuqarolik ma'lumotnoma kelgach topiladi", () => {
    expect(syncDraft(start(), source({ birthDate: "1987-08" }), COUNTRIES, null).birth_date).toBeNull()
    const german = source({ nationality: "Germaniya" })
    expect(syncDraft(start(), german, [], null).citizen_id).toBeNull()
    expect(syncDraft(start(), german, COUNTRIES, null).citizen_id).toBe(76)
    expect(syncDraft(start(), source(), [], null).citizen_id).toBe(173) // O'zbekiston — ma'lumotnomasiz ham
  })

  it("rasmiy yozilish o'sha pasport uchun saqlanadi, boshqasida mehmon formasidan olinadi", () => {
    const key = lookupKey(173, "AB1234567", "1987-08-16")
    const official = { ...syncDraft(start(), source(), COUNTRIES, null), surname: "NASIROV" }
    expect(syncDraft(official, source(), COUNTRIES, key).surname).toBe("NASIROV")
    expect(syncDraft(official, source(), COUNTRIES, null).surname).toBe("NOSIROV")
    expect(syncDraft(official, source({ passport: "AB1234568" }), COUNTRIES, key).surname).toBe("NOSIROV")
  })

  it("kartadagi JSHSHIR 14 raqam bo'lsa PINFL; fuqarolik almashsa tozalanadi", () => {
    const local = syncDraft(start(), source({ idNumber: "31234567890123" }), COUNTRIES, null)
    expect(local.pinfl).toBe("31234567890123")
    expect(syncDraft(start(), source({ idNumber: "12345" }), COUNTRIES, null).pinfl).toBe("")
    const foreign = syncDraft(local, source({ nationality: "Germaniya", idNumber: "31234567890123" }), COUNTRIES, null)
    expect(foreign.citizen_id).toBe(76)
    expect(foreign.pinfl).toBe("")
  })

  it("pasport o'zgarsa avvalgi rasmiy ma'lumot tozalanadi (boshqa odamniki bo'lishi mumkin)", () => {
    const filled = ready({ pinfl: "31234567890123", lastname: "IBRAGIMOVICH", passport_issued_by: "IIB", person_id: "55" })
    const cleared = dropOfficial(filled)
    expect([cleared.passport_date, cleared.pinfl, cleared.lastname, cleared.passport_issued_by, cleared.person_id]).toEqual([null, "", "", "", ""])
    expect([cleared.sex, cleared.surname, cleared.visit_type_id]).toEqual(["M", "NASIROV", 2]) // xodim tanlagani qoladi
    expect(dropOfficial(cleared)).toBe(cleared)
  })
})

describe("qachon bazadan so'raladi va shakl qachon tayyor", () => {
  it("kerakli ma'lumot bor bo'lsa so'rov yuborilmaydi", () => {
    expect(needsLookup(ready())).toBe(false)
    expect(needsLookup(ready({ sex: null }))).toBe(true)
    expect(needsLookup(ready({ passport_date: null }))).toBe(true)
    expect(needsLookup(ready({ citizen_id: 76 }))).toBe(true) // chet ellik — identifikator kerak
    expect(needsLookup(ready({ citizen_id: 76, person_id: "1234567890" }))).toBe(false)
    expect(needsLookup(ready({ citizen_id: null }))).toBe(false) // fuqaroliksiz so'rab bo'lmaydi
  })

  it("tayyorlik kirish vaqti va muddatsiz baholanadi", () => {
    expect(personProblems(ready())).toEqual([])
    expect(draftReady(ready())).toBe(true)
    expect(draftReady(ready({ sex: null }))).toBe(false)
    expect(draftReady(ready({ citizen_id: 76 }))).toBe(false)
    expect(draftReady(undefined)).toBe(false)
  })

  it("rasmiy ma'lumot mehmon formasining faqat BO'SH maydonlarini to'ldiradi", () => {
    const person = { surname: "NASIROV", firstname: "O'TKIR", pinfl: "31234567890123" }
    expect(guestFormPatch(person, { firstName: "", lastName: "", idNumber: "" })).toEqual({
      firstName: "O'tkir",
      lastName: "Nasirov",
      idNumber: "31234567890123",
    })
    expect(guestFormPatch(person, { firstName: "Utkir", lastName: " ", idNumber: "AA1" })).toEqual({ lastName: "Nasirov" })
    expect(titleName("ANNE-MARIE DE LA CRUZ")).toBe("Anne-Marie De La Cruz")
    expect(titleName(null)).toBe("")
  })
})

describe("fuqarolik kodi", () => {
  it("ro'yxatdagi har bir fuqarolik uchun kod bor", () => {
    for (const name of NATIONALITIES) {
      if (name === "Boshqa") continue
      expect(NATIONALITY_CODES[name], name).toMatch(/^[A-Z]{3}$/)
    }
    expect(new Set(Object.values(NATIONALITY_CODES)).size).toBe(Object.keys(NATIONALITY_CODES).length)
  })

  it("«Boshqa»: qo'lda yozilgan 3 harfli kod yoki ro'yxatdagi nom", () => {
    expect(nationalityCode("O'zbekiston")).toBe("UZB")
    expect(nationalityCode("Boshqa", "nga")).toBe("NGA")
    expect(nationalityCode("Boshqa", "Germaniya")).toBe("DEU")
    expect(nationalityCode("Boshqa", "Nigeriya")).toBeNull()
    expect(nationalityCode("", "")).toBeNull()
  })
})

describe("bron saqlanganda yuboriladigan shakllar", () => {
  it("asosiy mehmon va hamrohlar; bo'sh va takror shakl qo'shilmaydi", () => {
    const drafts = { "new:main": ready(), c1: ready({ surname: "MUSTERMANN" }), c2: emptyForm(), c3: undefined }
    const items = draftItems(drafts, "new:main", "g-main", ["c1", "c2", "c3", "g-main"])
    expect(items.map((item) => item.guest_id)).toEqual(["g-main", "c1"])
    expect(items[0].form.surname).toBe("NASIROV")
    // Bazadagi mehmon tanlangan — kalit uning id'si
    expect(draftItems({ g7: ready() }, "g7", "g7", []).map((item) => item.guest_id)).toEqual(["g7"])
    expect(draftItems(drafts, "new:main", null, [])).toEqual([])
  })
})

describe("kirishdan keyin nima ko'rsatiladi", () => {
  const result = (over: object) => ({ waiting: 0, done: 0, results: [], ...over })

  it("hammasi ro'yxatga olindi — «tayyor», eslatma yo'q", () => {
    expect(checkInOutcome(result({ done: 2 }), true)).toEqual({ kind: "done", count: 2 })
    expect(checkInOutcome(result({}), true)).toEqual({ kind: "none" })
  })

  it("shakl bor edi, lekin yuborilmadi — sababi bilan eslatma (sozlamadan qat'i nazar)", () => {
    const rejected = result({
      waiting: 1,
      done: 1,
      results: [
        { status: "registered", error: null },
        { status: "failed", error: "Xonada bo'sh o'rin yo'q" },
      ],
    })
    expect(checkInOutcome(rejected, false)).toEqual({ kind: "todo", note: "Xonada bo'sh o'rin yo'q" })
    const incomplete = result({ waiting: 1, results: [{ status: "draft", error: "Jinsi tanlanmagan" }] })
    expect(checkInOutcome(incomplete, true)).toEqual({ kind: "todo", note: "Jinsi tanlanmagan" })
  })

  it("shakl tayyorlanmagan yoki so'rov yiqildi — avvalgi eslatma (yoqilgan bo'lsa)", () => {
    expect(checkInOutcome(result({ waiting: 2 }), true)).toEqual({ kind: "prompt" })
    expect(checkInOutcome(result({ waiting: 2 }), false)).toEqual({ kind: "none" })
    expect(checkInOutcome(null, true)).toEqual({ kind: "prompt" })
    expect(checkInOutcome(null, false)).toEqual({ kind: "none" })
  })

  it("tayyorlangan shakl ham ro'yxatga olinishi kerak bo'lgan holat", () => {
    expect(["none", "draft", "failed"].every((s) => needsRegistration(s as never))).toBe(true)
    expect(["registered", "checked_out", "skipped", "sending"].some((s) => needsRegistration(s as never))).toBe(false)
  })
})
