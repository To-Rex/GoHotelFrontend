import { describe, expect, it } from "vitest"

import type { StaffNotification } from "../api/notifications"
import { freshNotifications, notificationLink } from "./notifications"

const note = (id: string, extra: Partial<StaffNotification> = {}): StaffNotification => ({
  id,
  type: "system",
  title: "7-xona tozalandi",
  message: "Xona bo'sh",
  timestamp: "2026-12-28T09:30:00+00:00",
  is_read: false,
  ...extra,
})

describe("freshNotifications", () => {
  it("birinchi yuklashda hech narsa qalqimaydi", () => {
    expect(freshNotifications(null, [note("a"), note("b")])).toEqual([])
  })

  it("faqat yangi va o'qilmagan xabarni qaytaradi", () => {
    const items = [note("new"), note("old"), note("read", { is_read: true })]
    expect(freshNotifications(new Set(["old"]), items).map((n) => n.id)).toEqual(["new"])
  })

  it("saytda o'z eslatmasi bor turlar ikkinchi marta qalqimaydi", () => {
    const items = [
      note("debt", { type: "debt", entity_type: "debt_left" }),
      // eski server entity_type bermaydi — mobil tur bo'yicha
      note("debt-old", { type: "debt" }),
      note("plan", { entity_type: "ai_plan" }),
      note("room", { entity_type: "room_cleaned" }),
    ]
    expect(freshNotifications(new Set(), items).map((n) => n.id)).toEqual(["room"])
  })
})

describe("notificationLink", () => {
  it("xabar turiga qarab sahifani topadi", () => {
    expect(notificationLink(note("1", { entity_type: "room_cleaned" }))).toBe("/hostess")
    expect(notificationLink(note("2", { entity_type: "feedback" }))).toBe("/feedback")
    expect(notificationLink(note("3", { entity_type: "ai_plan" }))).toBe("/assistant?panel=plans")
    expect(notificationLink(note("4", { entity_type: "debt_left", entity_id: "r 1" }))).toBe(
      "/booking?reservation=r%201"
    )
  })

  it("aniq joyi bo'lmasa — null", () => {
    expect(notificationLink(note("5", { entity_type: "debt_digest" }))).toBeNull()
    expect(notificationLink(note("6", { entity_type: "shift", entity_id: "s" }))).toBeNull()
    expect(notificationLink(note("7"))).toBeNull()
  })
})
