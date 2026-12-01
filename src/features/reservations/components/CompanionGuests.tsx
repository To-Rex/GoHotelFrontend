import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ChevronDown, Clock, Search, ScanLine, UserPlus, Video, X, CheckCircle2, Loader2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { DocumentScanner, type ScannedDoc } from "@/features/guests/components/DocumentScanner"
import { BirthDateSelect } from "@/features/guests/components/BirthDateSelect"
import { useCreateGuest, useGuest, useGuestMatches, useGuestSearch, searchGuests, uploadGuestFile } from "@/features/guests/api/guests"
import { ExistingGuestNotice } from "@/features/guests/components/ExistingGuestNotice"
import { FacePickerDialog } from "@/features/vision/components/FacePickerDialog"
import { GuestFaceRow } from "@/features/vision/components/GuestFaceRow"
import { GuestQuickEdit } from "@/features/guests/components/GuestQuickEdit"
import { guestSearchRank } from "@/features/guests/lib/search"
import {
  hasScanImages,
  linkScanToGuest,
  saveScanImages,
  type ScanImages,
} from "@/features/guests/api/documentImages"
import { PendingScanImages } from "@/features/guests/components/GuestDocumentImages"
import { useScanSettings } from "@/features/guests/api/scanSettings"
import {
  fetchSightingFile,
  useEnrollSighting,
  type SightingGroup,
} from "@/features/vision/api/vision"
import {
  DEFAULT_NATIONALITY,
  DOC_TYPES,
  MRZ_COUNTRY,
  NATIONALITIES,
} from "@/features/guests/constants"
import { usePermissions } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { sanitizePassport } from "../lib/booking"
import { tr } from "@/i18n"

/** Yangi hamroh formasidagi qiymatlar — qo'shimcha blok (masalan E-mehmon)
    shulardan foydalanadi */
export interface CompanionFormValues {
  firstName: string
  lastName: string
  passport: string
  birthDate: string
  nationality: string
  nationalityOther: string
  idNumber: string
  /** Hujjat skaneri o'qigan jins (MRZ): M — erkak, W — ayol */
  sex?: "M" | "W" | null
}

/** Qo'shimcha blok formaning BO'SH maydonlarini to'ldirishi uchun */
export type CompanionFormPatch = { firstName?: string; lastName?: string; idNumber?: string }

/* Xonadagi hamrohlar.

   Mehmonlar soni 1 dan ko'p bo'lsa, qolgan har bir kishi ham mehmon
   sifatida ro'yxatga olinadi: bazadan tanlanadi yoki shu yerda yaratiladi.
   Ular bazada haqiqiy mehmon yozuvi bo'ladi, ya'ni keyingi safar qidiruvda
   topiladi va hujjati saqlanib qoladi.

   Sozlamada "majburiy" yoqilgan bo'lsa, ro'yxat to'lmaguncha bron
   yaratilmaydi — buni chaqiruvchi `onChange` orqali biladi. */

export interface Companion {
  id: string
  name: string
}

/** Telefondan kelgan, hamrohga mo'ljallangan skan. `guestId` — server
    hujjat raqami bo'yicha mehmonni bazadan topgan bo'lsa. */
export interface CompanionScan {
  doc: ScannedDoc
  guestId?: string | null
  /** Telefon skani yozuvi — surati yangi hamrohga bog'lanadi */
  scanId?: string | null
}

/** Hamroh formasini to'ldirgan skan: vebdagi skaner suratlari yoki
    telefon skanining yozuvi */
type ScanSource = { images?: ScanImages | null; scanId?: string | null }

interface Props {
  /** Xonadagi jami mehmonlar soni (asosiy mehmon bilan birga) */
  adults: number
  /** Asosiy mehmon — hamroh sifatida ikkinchi marta tanlanmaydi */
  mainGuestId?: string
  /** Allaqachon xonada turgan hamrohlar — qidiruvda chiqmaydi */
  excludeGuestIds?: string[]
  value: Companion[]
  onChange: (next: Companion[]) => void
  /** Sozlamada majburiy qilinganmi — faqat ko'rsatish uchun */
  required: boolean
  hotelId?: string
  /** Bron qilinayotgan xonaning filiali — yuz tanlash oynasi shu bo'yicha
      filtrlanadi (asosiy mehmon formasidagi bilan bir xil) */
  branchId?: string | null
  /** Telefondan kelgan skan — birinchi bo'sh hamroh joyiga tushadi */
  incomingScan?: CompanionScan | null
  onIncomingScanHandled?: () => void
  onError: (message: string) => void
  /** "Hamrohlar (0/1)" sarlavhasini yashirish — bron boshqarish panelida
      o'zining sarlavhasi bor (turish davomida hamroh qo'shish) */
  hideHeader?: boolean
  /** Bo'sh joy matni; standart "N-mehmon tanlanmagan" */
  slotLabel?: (index: number) => string
  /** Berilsa bo'sh joyda "Kechikib keladi" tugmasi chiqadi — hamroh keyin
      keladi, kelganda bron oynasidan biriktiriladi */
  onMarkLate?: () => void
  /** Tanlangan hamroh qatori ostidagi qo'shimcha blok (E-mehmon shakli).
      Berilmasa hech narsa o'zgarmaydi. */
  renderPicked?: (companion: Companion) => ReactNode
  /** Yangi hamroh formasidagi qo'shimcha blok. `formId` — forma har
      ochilganda yangi: blok holati avvalgi hamrohnikiga aralashmaydi. */
  renderNewGuestExtra?: (
    values: CompanionFormValues,
    apply: (patch: CompanionFormPatch) => void,
    formId: number
  ) => ReactNode
  /** Yangi hamroh bazaga saqlandi (`formId` — u kiritilgan forma) */
  onGuestCreated?: (guest: { id: string }, formId: number) => void
}

const guestName = (g: any) =>
  `${g.first_name || ""} ${g.last_name || ""}`.trim() || tr("Ismsiz mehmon")

export const CompanionGuests = ({
  adults,
  mainGuestId,
  excludeGuestIds,
  value,
  onChange,
  required,
  hotelId,
  branchId,
  incomingScan,
  onIncomingScanHandled,
  onError,
  hideHeader = false,
  slotLabel,
  onMarkLate,
  renderPicked,
  renderNewGuestExtra,
  onGuestCreated,
}: Props) => {
  const { can } = usePermissions()
  const canCreateGuest = can("guest.create")
  const createGuestMutation = useCreateGuest()
  const enrollFaceMutation = useEnrollSighting()

  // Nechta hamroh kerak — asosiy mehmondan tashqarisi
  const slots = Math.max(adults - 1, 0)

  const [search, setSearch] = useState("")
  const [activeSlot, setActiveSlot] = useState<number | null>(null)
  /* Tanlangan hamrohning ochiq turgan paneli (tahrirlash + yuz) */
  const [expandedSlot, setExpandedSlot] = useState<number | null>(null)
  const [scanSlot, setScanSlot] = useState<number | null>(null)
  /* Yangi hamroh formasi ASOSIY mehmon formasi bilan bir xil maydonlarga
     ega: hamroh ham bazadagi to'la huquqli mijoz, uning yozuvi keyin
     qidiruvda chiqadi va hujjatlari saqlanadi — chala karta yaratmaymiz. */
  const [newGuest, setNewGuest] = useState<{
    first_name: string
    last_name: string
    phone: string
    passport_number: string
    birth_date: string
    nationality: string
    nationality_other: string
    id_document_type: string
    id_document_number: string
    address: string
    /** Skaner o'qigan jins — mehmon kartasiga yozilmaydi, qo'shimcha blok uchun */
    scan_sex?: "M" | "W"
  } | null>(null)

  /* Filial kamerasidan tanlangan yuz. Hamroh hali yaratilmagani uchun
     biriktirish saqlashda bo'ladi — asosiy mehmon formasidagi tartib. */
  const [facePickerOpen, setFacePickerOpen] = useState(false)
  const [pickedFace, setPickedFace] = useState<SightingGroup | null>(null)
  const [faceFile, setFaceFile] = useState<File | null>(null)
  /* Yangi hamroh formasi skandan to'ldirilgan bo'lsa — hujjat surati
     hamroh saqlangach uning kartasiga yoziladi */
  const [scanSource, setScanSource] = useState<ScanSource | null>(null)
  /* Yangi hamroh formasi har ochilganda oshadi (qo'shimcha blok uchun) */
  const formSeq = useRef(0)
  const { data: scanSettings } = useScanSettings()
  const storeScanImages = scanSettings?.store_images !== false

  /* Skan suratini mehmonga yozadi/bog'laydi. Xato tashlamaydi: muvaffaqiyat
     (yoki saqlanadigan narsa yo'qligi) — true. */
  const storeScanFor = async (guestId: string, source?: ScanSource | null) => {
    if (!source) return true
    let ok = true
    if (storeScanImages && hasScanImages(source.images)) {
      ok = (await saveScanImages(guestId, source.images)) !== "failed"
    }
    if (source.scanId) await linkScanToGuest(source.scanId, guestId)
    return ok
  }

  const clearFace = () => {
    setPickedFace(null)
    setFaceFile(null)
  }

  /* Tanlangan yuzning surati mehmon kartasiga ham yuklanadi — rasm
     yuklanmasa ham biriktirish ishlayveradi: vektor serverda saqlangan. */
  const handleFacePicked = async (group: SightingGroup) => {
    try {
      const file = await fetchSightingFile(
        group.best_sighting_id,
        `kamera-${Date.now()}.jpg`
      )
      setFaceFile(file)
    } catch {
      setFaceFile(null)
      onError(tr("Surat yuklanmadi, lekin yuz baribir biriktiriladi."))
    }
    setPickedFace(group)
  }

  const emptyNewGuest = () => ({
    first_name: "",
    last_name: "",
    phone: "",
    passport_number: "",
    birth_date: "",
    // Fuqarolik standart holda O'zbekiston bo'lib turadi
    nationality: DEFAULT_NATIONALITY,
    nationality_other: "",
    id_document_type: "",
    id_document_number: "",
    address: "",
  })

  // Allaqachon tanlanganlar va asosiy mehmon ro'yxatda ko'rinmaydi —
  // bir odam ikki marta yozilmasligi kerak
  const takenIds = useMemo(
    () =>
      new Set([
        ...(mainGuestId ? [mainGuestId] : []),
        ...(excludeGuestIds || []),
        ...value.map((c) => c.id),
      ]),
    [mainGuestId, excludeGuestIds, value]
  )

  const { data: searchResults = [], isFetching: searchFetching } = useGuestSearch(search)
  // Yangi hamroh formasi: passport/telefon bo'yicha bazadagi mos mehmonlar
  const { data: newGuestMatches = [] } = useGuestMatches(
    newGuest?.passport_number,
    newGuest?.phone,
    !!newGuest
  )
  const expandedCompanion = expandedSlot != null ? value[expandedSlot] : undefined
  const { data: liveGuest } = useGuest(expandedCompanion?.id)

  /* Qidiruv asosiy Mehmon bo'limi bilan BIR XIL: bo'sh qidiruvda hech
     kim ko'rsatilmaydi (butun baza ro'yxat bo'lib turmaydi), natija esa
     BITTA — eng mos mijoz. Boshidan mos kelgani ichidan mos kelganidan
     ustun turadi ("ali" yozilganda "Alisher" "Xalil"dan oldin). */
  const found = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return []
    const rank = (g: any): number =>
      guestSearchRank(g, search, { passport: true })
    return searchResults
      .filter((g) => !takenIds.has(g.id) && rank(g) < 2)
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 1)
  }, [searchResults, search, takenIds])

  /* Telefondan kelgan skan birinchi BO'SH joyga tushadi: mehmon server
     yoki hujjat raqami bo'yicha bazadan topilsa darhol tanlanadi, aks
     holda to'ldirilgan yangi mijoz formasi ochiladi — xodim tekshirib
     "Saqlash"ni bosadi, xolos. */
  useEffect(() => {
    if (!incomingScan) return
    onIncomingScanHandled?.()
    const index = value.length
    if (index >= slots) return
    const { doc, guestId } = incomingScan
    if (guestId && !takenIds.has(guestId)) {
      setAt(index, {
        id: guestId,
        name: `${doc.firstName || ""} ${doc.lastName || ""}`.trim() || tr("Mehmon"),
      })
      return
    }
    if (guestId) return // allaqachon asosiy mehmon yoki hamroh
    void handleScan(index, doc, { scanId: incomingScan.scanId })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingScan])

  if (slots === 0) return null

  const setAt = (index: number, companion: Companion | null) => {
    const next = [...value]
    if (companion) next[index] = companion
    else next.splice(index, 1)
    onChange(next.filter(Boolean))
    setActiveSlot(null)
    // Qatorlar surilganda panel boshqa hamrohga ochilib qolmasin
    setExpandedSlot(null)
    setSearch("")
    setNewGuest(null)
    setScanSource(null)
    // Tanlangan yuz keyingi hamrohga meros bo'lib o'tmasligi kerak
    clearFace()
  }

  const pickExisting = (index: number, g: any) =>
    setAt(index, { id: g.id, name: guestName(g) })

  // Skanerlangan hujjat bo'yicha bazadan qidirish; topilmasa yangi mehmon
  // formasi shu ma'lumot bilan to'ldiriladi
  const handleScan = async (index: number, doc: ScannedDoc, source?: ScanSource) => {
    const norm = (s?: string | null) => (s || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase()
    const pass = norm(doc.documentNumber)
    const personal = doc.pinflVerified ? norm(doc.personalNumber) : ""
    const keys = [
      ...(pass.length >= 5 ? [pass] : []),
      ...(personal.length >= 8 ? [personal] : []),
    ]
    let match: any = null
    for (const key of keys) {
      try {
        const results = await searchGuests(key)
        match =
          results.find(
            (g) =>
              !takenIds.has(g.id) &&
              (norm(g.passport_number) === key || norm(g.id_document_number) === key)
          ) || null
        if (match) break
      } catch {
        // Server javob bermasa — keyingi kalitni sinaymiz
      }
    }
    if (match) {
      pickExisting(index, match)
      // Bazadan topildi — skanerlangan hujjat surati uning kartasiga
      void storeScanFor(match.id, source)
      return
    }
    setActiveSlot(index)
    clearFace()
    setScanSource(source && (hasScanImages(source.images) || source.scanId) ? source : null)
    const mapped = doc.nationality ? MRZ_COUNTRY[doc.nationality] : undefined
    formSeq.current += 1
    setNewGuest({
      ...emptyNewGuest(),
      ...(doc.sex ? { scan_sex: doc.sex === "M" ? ("M" as const) : ("W" as const) } : {}),
      first_name: doc.firstName || "",
      last_name: doc.lastName || "",
      passport_number: doc.documentNumber ? sanitizePassport(doc.documentNumber) : "",
      birth_date: doc.birthDate || "",
      nationality: doc.nationality
        ? mapped && NATIONALITIES.includes(mapped)
          ? mapped
          : "Boshqa"
        : DEFAULT_NATIONALITY,
      nationality_other: mapped ? "" : doc.nationality || "",
      id_document_type: doc.documentType || "",
      // Xalqaro MRZ'dagi qo'shimcha maydon avtomatik JSHSHIR emas —
      // faqat O'zbekiston hujjatida tasdiqlangan bo'lsa olinadi
      id_document_number: doc.pinflVerified ? doc.personalNumber || "" : "",
    })
  }

  const saveNewGuest = async (index: number) => {
    if (!newGuest?.first_name.trim()) {
      onError(tr("Hamroh mehmonning ismini kiriting."))
      return
    }
    try {
      const created = await createGuestMutation.mutateAsync({
        first_name: newGuest.first_name.trim(),
        last_name: newGuest.last_name.trim() || "",
        phone: newGuest.phone.trim() || undefined,
        passport_number: newGuest.passport_number.trim()
          ? sanitizePassport(newGuest.passport_number) || undefined
          : undefined,
        birth_date: newGuest.birth_date || undefined,
        nationality:
          newGuest.nationality === "Boshqa"
            ? newGuest.nationality_other.trim() || undefined
            : newGuest.nationality || undefined,
        id_document_type: newGuest.id_document_type || undefined,
        id_document_number: newGuest.id_document_number.trim() || undefined,
        address: newGuest.address.trim() || undefined,
        hotelId,
      })

      /* Yuz tanlangan bo'lsa — endi mehmon id'si bor. Surat va biriktirish
         hamrohni BUZMAYDI: yiqilsa xodim ogohlantiriladi, yozuv esa
         saqlangan bo'ladi (yuzni keyin qabulxona panelidan biriktirsa
         bo'ladi) — asosiy mehmon formasidagi tartib. */
      if (faceFile) {
        try {
          await uploadGuestFile(created.id, faceFile, "photo", hotelId)
        } catch (uploadError) {
          console.error("Surat yuklashda xatolik", uploadError)
        }
      }
      if (pickedFace) {
        try {
          await enrollFaceMutation.mutateAsync({
            sightingId: pickedFace.best_sighting_id,
            // Guruhning hamma ko'rinishlari: bir necha epizoddan yig'ilgan
            // shablon aniqroq, qolganlari ro'yxatda qolib ketmaydi
            sightingIds: pickedFace.sighting_ids,
            guestId: created.id,
            // Xodim suratni ataylab tanladi — rozilik shu harakat bilan
            consent: true,
          })
        } catch (enrollError) {
          console.error("Yuzni biriktirishda xatolik", enrollError)
          onError(
            tr("Hamroh saqlandi, lekin yuz biriktirilmadi — uni qabulxona panelidan qayta biriktirishingiz mumkin.")
          )
        }
      }

      if (!(await storeScanFor(created.id, scanSource))) {
        onError(tr("Hamroh saqlandi, lekin hujjat surati saqlanmadi."))
      }

      onGuestCreated?.(created, formSeq.current)
      setAt(index, { id: created.id, name: guestName(created) })
    } catch (e: any) {
      onError(
        e?.response?.data?.detail || tr("Hamroh mehmonni saqlab bo'lmadi. Qayta urinib ko'ring.")
      )
    }
  }

  return (
    <div className="space-y-2">
      {!hideHeader && (
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-medium text-gray-700">
            {tr("Hamrohlar")}{" "}
            <span className={cn("text-xs", required ? "text-red-500" : "text-gray-400")}>
              ({value.length}/{slots}
              {required ? tr(" — majburiy") : ""})
            </span>
          </label>
        </div>
      )}

      {Array.from({ length: slots }).map((_, index) => {
        const picked = value[index]
        if (picked) {
          /* Hamroh ham asosiy mehmon kabi to'la huquqli mijoz: qatori
             ochilganda xuddi Mehmon qismidagi imkoniyatlar chiqadi —
             joyida tahrirlash va filial kamerasidan yuz biriktirish.
             Ism bazadagi jonli yozuvdan olinadi: tahrirdan keyin
             qatordagi nom ham darhol yangilanadi. */
          const live = expandedSlot === index ? liveGuest : undefined
          const expanded = expandedSlot === index
          return (
            <div key={index} className="rounded-lg border border-gray-200 bg-white">
              <div className="flex items-center gap-2.5 px-3 py-2">
                <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-600" />
                <span className="min-w-0 flex-1 truncate text-sm text-gray-900">
                  {live ? guestName(live) : picked.name}
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedSlot(expanded ? null : index)}
                  title={tr("Tahrirlash va yuz biriktirish")}
                  className="flex-shrink-0 rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
                >
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 transition-transform",
                      expanded && "rotate-180"
                    )}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setAt(index, null)}
                  title={tr("Ro'yxatdan olib tashlash")}
                  className="flex-shrink-0 rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {expanded && (
                <div className="space-y-2 border-t border-gray-100 px-3 pb-2.5 pt-2">
                  {/* Xato ma'lumot mehmon qarshingda turganda bilinadi —
                      shu yerning o'zida to'g'rilanadi */}
                  <GuestQuickEdit
                    guest={{ ...(live || {}), guest_id: picked.id }}
                  />
                  {/* Yuzi bo'lmasa — hoziroq biriktirish. Hamroh allaqachon
                      bazada bor, shuning uchun biriktirish darhol bajariladi */}
                  <GuestFaceRow
                    guestId={picked.id}
                    branchId={branchId}
                    className="border-t border-gray-100 pt-2"
                  />
                </div>
              )}
              {renderPicked?.(picked)}
            </div>
          )
        }

        const isActive = activeSlot === index
        return (
          <div
            key={index}
            className={cn(
              "rounded-lg border px-3 py-2",
              required ? "border-amber-300 bg-amber-50/40" : "border-dashed border-gray-300"
            )}
          >
            {!isActive ? (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm text-gray-500">
                  {slotLabel ? slotLabel(index) : tr("{{n}}-mehmon tanlanmagan", { n: index + 2 })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSlot(index)
                    setNewGuest(null)
                    setSearch("")
                  }}
                  className="flex-shrink-0 rounded-md border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50"
                >
                  {tr("Tanlash")}
                </button>
                {/* Hamroh ham mijoz — yangisini shu yerning o'zida qo'shish
                    mumkin (ilgari bu qidiruv ichidagi kichik havola edi) */}
                {canCreateGuest && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSlot(index)
                      setSearch("")
                      clearFace()
                      formSeq.current += 1
                      setNewGuest(emptyNewGuest())
                    }}
                    className="flex flex-shrink-0 items-center gap-1 rounded-md border border-primary-200 bg-primary-50 px-2 py-1 text-xs font-medium text-primary-700 transition-colors hover:bg-primary-100"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {tr("Yangi mijoz")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScanSlot(index)}
                  title={tr("Passport yoki ID kartani skanerlash")}
                  className="flex flex-shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  {tr("Skaner")}
                </button>
                {/* Hamroh hozir yo'q — keyin keladi: joy band qilinadi,
                    kelganda bron oynasidan biriktiriladi */}
                {onMarkLate && (
                  <button
                    type="button"
                    onClick={onMarkLate}
                    title={tr("Hamroh keyinroq keladi — joyi band qilinadi, kelganda bron oynasida biriktiriladi")}
                    className="flex flex-shrink-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-100"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    {tr("Kechikib keladi")}
                  </button>
                )}
              </div>
            ) : newGuest ? (
              /* Yangi hamroh — eng zarur maydonlar */
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    className="h-9"
                    placeholder={tr("Familiya")}
                    value={newGuest.last_name}
                    onChange={(e) =>
                      setNewGuest({ ...newGuest, last_name: e.target.value })
                    }
                  />
                  <Input
                    className="h-9"
                    placeholder={tr("Ism *")}
                    value={newGuest.first_name}
                    onChange={(e) =>
                      setNewGuest({ ...newGuest, first_name: e.target.value })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    className="h-9"
                    placeholder={tr("Telefon")}
                    value={newGuest.phone}
                    onChange={(e) => setNewGuest({ ...newGuest, phone: e.target.value })}
                  />
                  <Input
                    className="h-9"
                    placeholder={tr("Passport")}
                    autoCapitalize="characters"
                    value={newGuest.passport_number}
                    onChange={(e) =>
                      setNewGuest({
                        ...newGuest,
                        passport_number: sanitizePassport(e.target.value),
                      })
                    }
                  />
                </div>
                {/* Bazada shunday mehmon bor — hamroh sifatida shuni tanlash */}
                <ExistingGuestNotice
                  compact
                  matches={newGuestMatches.filter((g) => !takenIds.has(g.id))}
                  onSelect={(g) => {
                    pickExisting(index, g)
                    setNewGuest(null)
                  }}
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[11px] font-medium text-gray-500">
                      {tr("Tug'ilgan sana")}
                    </label>
                    <BirthDateSelect
                      value={newGuest.birth_date}
                      onChange={(birthDate) =>
                        setNewGuest({ ...newGuest, birth_date: birthDate })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-medium text-gray-500">
                      {tr("Fuqaroligi")}
                    </label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                      value={newGuest.nationality}
                      onChange={(e) =>
                        setNewGuest({ ...newGuest, nationality: e.target.value })
                      }
                    >
                      {NATIONALITIES.map((n) => (
                        <option key={n} value={n}>
                          {tr(n)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {newGuest.nationality === "Boshqa" && (
                  <Input
                    className="h-9"
                    placeholder={tr("Fuqaroligini kiriting")}
                    value={newGuest.nationality_other}
                    onChange={(e) =>
                      setNewGuest({ ...newGuest, nationality_other: e.target.value })
                    }
                  />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[11px] font-medium text-gray-500">
                      {tr("Hujjat turi")}
                    </label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                      value={newGuest.id_document_type}
                      onChange={(e) =>
                        setNewGuest({ ...newGuest, id_document_type: e.target.value })
                      }
                    >
                      {DOC_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-medium text-gray-500">
                      {tr("Shaxsiy raqam/JSHSHIR")}
                    </label>
                    <Input
                      className="h-9"
                      placeholder={tr("JSHSHIR")}
                      value={newGuest.id_document_number}
                      onChange={(e) =>
                        setNewGuest({
                          ...newGuest,
                          id_document_number: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <Input
                  className="h-9"
                  placeholder={tr("Manzil")}
                  value={newGuest.address}
                  onChange={(e) =>
                    setNewGuest({ ...newGuest, address: e.target.value })
                  }
                />
                {renderNewGuestExtra?.(
                  {
                    firstName: newGuest.first_name,
                    lastName: newGuest.last_name,
                    passport: newGuest.passport_number,
                    birthDate: newGuest.birth_date,
                    nationality: newGuest.nationality,
                    nationalityOther: newGuest.nationality_other,
                    idNumber: newGuest.id_document_number,
                    sex: newGuest.scan_sex ?? null,
                  },
                  (patch) =>
                    setNewGuest((prev) =>
                      prev
                        ? {
                            ...prev,
                            first_name: patch.firstName ?? prev.first_name,
                            last_name: patch.lastName ?? prev.last_name,
                            id_document_number: patch.idNumber ?? prev.id_document_number,
                          }
                        : prev
                    ),
                  formSeq.current
                )}
                {storeScanImages && <PendingScanImages scan={scanSource?.images ?? null} />}
                {/* Filial IP kamerasidan yuz — asosiy mehmon formasidagi
                    bilan bir xil imkoniyat: mehmon qabulxonaga kelganda
                    kamera uni allaqachon suratga olgan bo'ladi */}
                {pickedFace ? (
                  <div className="flex items-center gap-2 rounded-md border border-primary-200 bg-primary-50/60 px-2.5 py-1.5">
                    <Video className="h-4 w-4 flex-shrink-0 text-primary-600" />
                    <span className="min-w-0 flex-1 truncate text-[11px] text-primary-700">
                      {tr("{{camera}} kamerasidan{{photos}} — hamroh saqlangach yuzi biriktiriladi", { camera: pickedFace.camera_name || pickedFace.camera_id, photos: pickedFace.count > 1 ? tr(" · {{count}} ta surat", { count: pickedFace.count }) : "" })}
                    </span>
                    <button
                      type="button"
                      onClick={clearFace}
                      title={tr("Yuz tanlovini bekor qilish")}
                      className="flex-shrink-0 rounded-md p-0.5 text-primary-400 transition-colors hover:bg-primary-100 hover:text-primary-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setFacePickerOpen(true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-primary-300 bg-primary-50/40 px-2.5 py-2 text-xs font-medium text-primary-700 transition-colors hover:border-primary-500 hover:bg-primary-50"
                  >
                    <Video className="h-4 w-4 text-primary-500" />
                    {tr("Filial kamerasidan yuz biriktirish")}
                    <span className="font-normal text-primary-500/80">
                      {tr("· keyingi tashrifda avtomatik tanaladi")}
                    </span>
                  </button>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => saveNewGuest(index)}
                    disabled={createGuestMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
                  >
                    {createGuestMutation.isPending && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    {tr("Saqlash")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewGuest(null)
                      setScanSource(null)
                      clearFace()
                    }}
                    className="rounded-md px-2 py-1.5 text-xs text-gray-500 hover:bg-gray-100"
                  >
                    {tr("Ro'yxatga qaytish")}
                  </button>
                </div>
              </div>
            ) : (
              /* Bazadan tanlash */
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                  <Input
                    className="h-9 pl-8"
                    placeholder={tr("Ism, telefon yoki passport...")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    autoFocus
                  />
                </div>
                {search.trim() ? (
                  <div className="max-h-32 divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200">
                    {found.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => pickExisting(index, g)}
                        className="w-full px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-gray-50"
                      >
                        <span className="font-medium">{guestName(g)}</span>
                        {g.phone && <span className="ml-2 text-gray-400">{g.phone}</span>}
                      </button>
                    ))}
                    {found.length === 0 && (
                      <p className="px-2.5 py-3 text-center text-xs text-gray-400">
                        {searchFetching ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            {tr("Yuklanmoqda...")}
                          </span>
                        ) : (
                          tr("Mijoz topilmadi")
                        )}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="px-1 text-xs leading-relaxed text-gray-400">
                    {tr("Mijozni topish uchun ism, telefon yoki passport raqamini yozing — yoki hujjatini skanerlang")}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  {canCreateGuest && (
                    <button
                      type="button"
                      onClick={() => {
                        formSeq.current += 1
                        setNewGuest(emptyNewGuest())
                        setScanSource(null)
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      {tr("+ Yangi mijoz qo'shish")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveSlot(null)}
                    className="ml-auto rounded-md px-2 py-1 text-xs text-gray-500 hover:bg-gray-100"
                  >
                    {tr("Yopish")}
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {/* Filial kamerasidan yuz tanlash — filial bron qilinayotgan
          xonadan olinadi, boshqa filial suratlari bu yerga tushmaydi */}
      <FacePickerDialog
        open={facePickerOpen}
        onOpenChange={setFacePickerOpen}
        branchId={branchId}
        onSelect={handleFacePicked}
      />

      {/* Hujjat skaneri — qaysi hamroh uchun ochilgan bo'lsa o'shanga */}
      <DocumentScanner
        open={scanSlot !== null}
        onOpenChange={(open) => !open && setScanSlot(null)}
        onResult={(doc, images) => {
          if (scanSlot !== null) void handleScan(scanSlot, doc, { images })
          setScanSlot(null)
        }}
      />
    </div>
  )
}
