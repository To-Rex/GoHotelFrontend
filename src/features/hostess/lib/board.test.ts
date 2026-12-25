import { describe, expect, it } from "vitest"

import type { HostessGuest, HostessRoom, HostessStay } from "../api/hostess"
import {
  actionErrorText,
  checkoutText,
  cleaningText,
  durationText,
  searchRows,
  stayPeriod,
} from "./board"

const stay = (over: Partial<HostessStay> = {}): HostessStay => ({
  reservation_id: "r1",
  reservation_number: "RES-1",
  room_id: "room1",
  room_number: "101",
  room_status: "RESERVED",
  guest_name: "Ali Valiyev",
  guests: 2,
  booking_type: "DAILY",
  check_in_date: "2026-12-26",
  check_out_date: "2026-12-28",
  check_in_datetime: null,
  check_out_datetime: null,
  ...over,
})

const guest = (over: Partial<HostessGuest> = {}): HostessGuest => ({
  ...stay({ room_status: "OCCUPIED" }),
  expected_checkout: "2026-12-28T12:00:00",
  minutes_until_checkout: 135,
  is_overdue: false,
  has_debt: false,
  ...over,
})

describe("searchRows", () => {
  const rows = [stay(), stay({ room_number: "205", guest_name: null })]

  it("xona raqami yoki mehmon ismi bo'yicha topadi", () => {
    expect(searchRows(rows, " ali ")).toHaveLength(1)
    expect(searchRows(rows, "20").map((r) => r.room_number)).toEqual(["205"])
    expect(searchRows(rows, "")).toHaveLength(2)
    expect(searchRows(rows, "yo'q")).toEqual([])
  })
})

describe("stayPeriod", () => {
  it("kunlik bron — sanalar, soatlik — soatlar", () => {
    expect(stayPeriod(stay())).toBe("26.12 → 28.12")
    expect(
      stayPeriod(
        stay({
          check_out_date: "2026-12-26",
          check_in_datetime: "2026-12-26T14:00:00",
          check_out_datetime: "2026-12-26T18:00:00",
        })
      )
    ).toBe("26.12 14:00 → 18:00")
  })
})

describe("checkoutText", () => {
  it("qolgan vaqt, kechikish va uzoq sana", () => {
    expect(durationText(135)).toBe("2 soat 15 daqiqa")
    expect(durationText(-40)).toBe("40 daqiqa")
    expect(checkoutText(guest())).toBe("Chiqishga 2 soat 15 daqiqa qoldi (12:00)")
    expect(checkoutText(guest({ is_overdue: true, minutes_until_checkout: -1500 }))).toBe(
      "Chiqish vaqti o'tgan: 1 kun 1 soat"
    )
    expect(checkoutText(guest({ minutes_until_checkout: 3000 }))).toBe("Chiqish: 28.12 12:00")
  })
})

describe("cleaningText", () => {
  const room = (over: Partial<HostessRoom>): HostessRoom => ({
    room_id: "room1",
    room_number: "101",
    room_status: "CLEANING",
    task_status: "OPEN",
    progress: 0,
    cleaner_name: null,
    started_at: null,
    ...over,
  })

  it("farrosh va vazifa holatini aytadi", () => {
    expect(cleaningText(room({ task_status: null }))).toBe("Tozalash vazifasi yo'q")
    expect(cleaningText(room({}))).toBe("Farrosh biriktirilmagan — hali boshlamagan")
    expect(
      cleaningText(room({ task_status: "IN_PROGRESS", progress: 40, cleaner_name: "Zarina A" }))
    ).toBe("Zarina A — tozalamoqda (40%)")
  })
})

describe("actionErrorText", () => {
  const error = (status: number, error_code?: string, detail?: string) => ({
    response: { status, data: { error_code, detail } },
  })

  it("server kodini tushunarli matnga aylantiradi", () => {
    expect(actionErrorText(error(422, "ROOM_NOT_READY", "Room is not in RESERVED status"))).toMatch(
      /^Xona hali tayyor emas/
    )
    expect(actionErrorText(error(409, "ROOM_NOT_CLEANING"))).toMatch(/tozalash holatida emas/)
    expect(actionErrorText(error(403))).toBe("Bu amal uchun ruxsatingiz yo'q.")
    // Notanish kod — serverning o'z matni
    expect(actionErrorText(error(409, "SOMETHING", "Server matni"))).toBe("Server matni")
  })
})
