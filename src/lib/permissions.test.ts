import { describe, it, expect } from "vitest"
import {
  ROUTE_PERMISSIONS,
  ADMIN_ONLY_ROUTES,
  SETTINGS_ROUTES,
  isAdminType,
  canManageSettingsType,
  canSwitchBranchType,
  canSwitchContextType,
  normalizeRoute,
} from "./permissions"

/* Marshrut ruxsatlari.

   Bu jadval kim qaysi sahifani ko'rishini belgilaydi, shuning uchun undagi
   xato jimgina yuz beradi: sahifa kerak bo'lmagan odamga ochilib qoladi yoki
   kerakligidan yopilib qoladi. Quyidagi testlar shu qarorlarni yozib qo'yadi. */

// Menejer belgisi — butun ilovada shu ruxsat bilan aniqlanadi
const MANAGER = "shift.force_close"

// `usePermissions.canRoute` bilan bir xil qoida (admin bypass alohida)
const employeeCanSee = (path: string, codes: string[]): boolean => {
  if (SETTINGS_ROUTES.includes(path)) return false
  if (ADMIN_ONLY_ROUTES.includes(path)) return false
  const required = ROUTE_PERMISSIONS[path] ?? []
  if (required.length === 0) return true
  return required.some((c) => codes.includes(c))
}

const RECEPTION = [
  "reservation.create",
  "reservation.view",
  "reservation.update",
  "guest.view",
  "guest.create",
  "guest.update",
  "room.view",
  "finance.payment.create",
]

const MANAGER_CODES = [...RECEPTION, MANAGER, "report.view", "employee.view"]

describe("Mehmonlar sahifasi", () => {
  it("qabulxona xodimiga ko'rinmaydi", () => {
    // guest.view bo'lsa ham — sahifa menejer va admin uchun
    expect(RECEPTION).toContain("guest.view")
    expect(employeeCanSee("/guests", RECEPTION)).toBe(false)
  })

  it("menejerga ko'rinadi", () => {
    expect(employeeCanSee("/guests", MANAGER_CODES)).toBe(true)
  })

  it("menejer belgisi bilan boshqariladi", () => {
    expect(ROUTE_PERMISSIONS["/guests"]).toEqual([MANAGER])
  })

  it("administrator uchun ochiq (bypass ADMIN_ONLY ro'yxatiga kirmaydi)", () => {
    // `can()` da isAdmin har doim true qaytaradi, shuning uchun bu marshrut
    // faqat adminlar ro'yxatida bo'lmasligi yetarli
    expect(ADMIN_ONLY_ROUTES).not.toContain("/guests")
  })
})

describe("Qabulxona xodimining ishi cheklanmaydi", () => {
  it("bron qilish sahifasi ochiq qoladi", () => {
    // Mehmon qidirish/qo'shish "Yangi bandlov" oynasida — shu sahifada
    expect(employeeCanSee("/booking", RECEPTION)).toBe(true)
  })

  it("xonalar sahifasi ochiq qoladi", () => {
    expect(employeeCanSee("/rooms", RECEPTION)).toBe(true)
  })

  it("kassa va shaxsiy hisobot ochiq qoladi", () => {
    expect(employeeCanSee("/cash-reports", RECEPTION)).toBe(true)
    expect(employeeCanSee("/my-reports", RECEPTION)).toBe(true)
  })

  it("xarajatlar va xabarlar hammaga ochiq", () => {
    expect(employeeCanSee("/expenses", RECEPTION)).toBe(true)
    expect(employeeCanSee("/messages", RECEPTION)).toBe(true)
  })
})

describe("Menejer marshrutlari bir xil belgida", () => {
  it("smenalar tarixi ham menejer belgisida", () => {
    expect(ROUTE_PERMISSIONS["/shifts"]).toEqual([MANAGER])
    expect(employeeCanSee("/shifts", RECEPTION)).toBe(false)
    expect(employeeCanSee("/shifts", MANAGER_CODES)).toBe(true)
  })

  it("sozlamalar faqat sozlovchi va tizim ma'muri uchun", () => {
    expect(SETTINGS_ROUTES).toEqual(["/settings", "/settings/receipt"])
    expect(employeeCanSee("/settings", MANAGER_CODES)).toBe(false)
    expect(employeeCanSee("/settings/receipt", MANAGER_CODES)).toBe(false)
    expect(canManageSettingsType("CONFIGURATOR")).toBe(true)
    expect(canManageSettingsType("SUPER_ADMIN")).toBe(true)
    // Mehmonxona administratori ham ko'rmaydi
    expect(canManageSettingsType("ADMIN")).toBe(false)
    expect(canManageSettingsType("EMPLOYEE")).toBe(false)
    expect(canManageSettingsType(undefined)).toBe(false)
  })

  it("yo'l varianti bilan ham sozlamalar yopiq qoladi", () => {
    expect(normalizeRoute("/Settings/receipt/")).toBe("/settings/receipt")
    expect(normalizeRoute("/settings//")).toBe("/settings")
    expect(normalizeRoute("/")).toBe("/")
    expect(normalizeRoute("")).toBe("/")
    expect(SETTINGS_ROUTES).toContain(normalizeRoute("/SETTINGS"))
  })

  it("qurilmalar, ilovalar va AI sarfi — faqat administratorlarda", () => {
    expect(ADMIN_ONLY_ROUTES).toEqual(["/devices", "/apps", "/ai-usage"])
  })
})

describe("sozlovchi (CONFIGURATOR)", () => {
  it("tanlangan mehmonxonada administrator kabi", () => {
    expect(isAdminType("CONFIGURATOR")).toBe(true)
    expect(isAdminType("ADMIN")).toBe(true)
    expect(isAdminType("SUPER_ADMIN")).toBe(true)
    expect(isAdminType("EMPLOYEE")).toBe(false)
  })

  it("mehmonxona/filialni faqat sozlovchi va tizim ma'muri tanlaydi", () => {
    expect(canSwitchContextType("CONFIGURATOR")).toBe(true)
    expect(canSwitchContextType("SUPER_ADMIN")).toBe(true)
    expect(canSwitchContextType("ADMIN")).toBe(false)
    expect(canSwitchContextType("EMPLOYEE")).toBe(false)
  })

  it("filialni administrator ham tanlaydi, xodim — yo'q", () => {
    expect(canSwitchBranchType("ADMIN")).toBe(true)
    expect(canSwitchBranchType("CONFIGURATOR")).toBe(true)
    expect(canSwitchBranchType("SUPER_ADMIN")).toBe(true)
    expect(canSwitchBranchType("EMPLOYEE")).toBe(false)
    expect(canSwitchBranchType(undefined)).toBe(false)
  })
})

describe("Hostes sahifasi", () => {
  const HOSTESS = ["hostess.check_in", "hostess.check_out", "hostess.room_clean"]
  const HOUSEKEEPER = ["room.view", "room.status.update", "housekeeping.task.update"]
  const CLOSED = ["/", "/booking", "/rooms", "/guests", "/finance", "/cashbook", "/shop",
    "/my-reports", "/cash-reports", "/housekeeping", "/employees", "/permissions", "/shifts",
    "/warehouse", "/feedback", "/services", "/room-types", "/devices", "/settings"]

  it("uchta ruxsatdan bittasi bo'lsa ochiladi", () => {
    for (const code of HOSTESS) expect(employeeCanSee("/hostess", [code])).toBe(true)
  })

  it("qabulxona va farrosh ruxsatlari bilan ochilmaydi", () => {
    expect(employeeCanSee("/hostess", RECEPTION)).toBe(false)
    expect(employeeCanSee("/hostess", HOUSEKEEPER)).toBe(false)
    expect(employeeCanSee("/hostess", MANAGER_CODES)).toBe(false)
  })

  it("hostesga pul, bron va boshqaruv sahifalari yopiq", () => {
    for (const path of CLOSED) expect([path, employeeCanSee(path, HOSTESS)]).toEqual([path, false])
  })
})
