import { describe, expect, it } from "vitest"

import { passwordFormError, passwordServerError } from "./password"

describe("parolni o'zgartirish formasi", () => {
  it("to'g'ri to'ldirilgan forma yuboriladi", () => {
    expect(passwordFormError("eski-parol", "yangi-parol", "yangi-parol")).toBeNull()
  })

  it("har bir xato o'z matni bilan, tartib bilan", () => {
    const errors = [
      passwordFormError("", "yangi-parol", "yangi-parol"),
      passwordFormError("eski-parol", "12345", "12345"),
      passwordFormError("eski-parol", "eski-parol", "eski-parol"),
      passwordFormError("eski-parol", "yangi-parol", "yangi-paro1"),
    ]
    expect(errors.every(Boolean)).toBe(true)
    expect(new Set(errors).size).toBe(4)
    expect(errors[1]).toContain("6")
  })

  it("server kodlari matnga aylanadi, notanishi — yo'q", () => {
    for (const code of ["WRONG_PASSWORD", "SAME_PASSWORD", "PASSWORD_TOO_LONG"]) {
      expect(passwordServerError(code)).toBeTruthy()
    }
    expect(passwordServerError("DB_CONFLICT")).toBeNull()
    expect(passwordServerError(undefined)).toBeNull()
  })
})
