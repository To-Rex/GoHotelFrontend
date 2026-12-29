import {
  AxiosError,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from "axios"
import axios from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { api } from "./api"
import {
  FORCED_LOGOUT_CODE,
  PASSWORD_CHANGED_CODE,
  forcedLoginPath,
  forcedReasonIn,
} from "./forcedLogout"

const FORCED_LOGIN_PATH = forcedLoginPath("forced")

/* Administrator xodimni hisobdan chiqardi: server 401 `FORCED_LOGOUT`
   qaytaradi. So'rov haqiqatan `api` orqali o'tadi (interceptorlar bilan),
   faqat tarmoq o'rniga server javobi soxtalashtiriladi. */

const refused = (status: number, data: unknown, config: InternalAxiosRequestConfig) =>
  new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    config,
    {},
    { status, statusText: "", headers: {}, config, data }
  )

const respondWith =
  (status: number, data: unknown): AxiosAdapter =>
  async (config) => {
    throw refused(status, data, config)
  }

const FORCED = { detail: "Administrator sizni hisobdan chiqardi. Qayta kiring.", error_code: FORCED_LOGOUT_CODE }

const originalAdapter = api.defaults.adapter
let tokens: Map<string, string>
let replace: ReturnType<typeof vi.fn>
let location: { pathname: string; href: string; replace: typeof replace }

beforeEach(() => {
  tokens = new Map([
    ["accessToken", "acc"],
    ["refreshToken", "ref"],
  ])
  replace = vi.fn()
  location = { pathname: "/booking", href: "", replace }
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => tokens.get(k) ?? null,
    setItem: (k: string, v: string) => void tokens.set(k, v),
    removeItem: (k: string) => void tokens.delete(k),
  })
  vi.stubGlobal("window", { location })
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("401 FORCED_LOGOUT", () => {
  it("sessiya tozalanadi, xodim sababi yozilgan kirish sahifasiga o'tadi, token yangilanmaydi", async () => {
    api.defaults.adapter = respondWith(401, FORCED)
    const refresh = vi.spyOn(axios, "post")

    await expect(api.get("/auth/session")).rejects.toBeTruthy()

    expect(replace).toHaveBeenCalledWith(FORCED_LOGIN_PATH)
    expect(tokens.has("accessToken") || tokens.has("refreshToken")).toBe(false)
    expect(refresh).not.toHaveBeenCalled()
    expect(forcedReasonIn("?reason=forced")).toBe("forced")
  })

  it("parol boshqa qurilmada almashtirilgan — o'z sababi bilan", async () => {
    api.defaults.adapter = respondWith(401, { detail: "Parol o'zgartirildi.", error_code: PASSWORD_CHANGED_CODE })

    await expect(api.get("/auth/session")).rejects.toBeTruthy()

    expect(replace).toHaveBeenCalledWith("/login?reason=password")
    expect(tokens.has("accessToken") || tokens.has("refreshToken")).toBe(false)
    expect(forcedReasonIn("?reason=password")).toBe("password")
  })

  it("access token eskirgan bo'lsa, sabab token yangilash javobidan olinadi", async () => {
    api.defaults.adapter = respondWith(401, { detail: "Invalid or expired token" })
    vi.spyOn(axios, "post").mockImplementation(async (_url, _body, config) => {
      throw refused(401, FORCED, (config ?? {}) as InternalAxiosRequestConfig)
    })

    await expect(api.get("/rooms/")).rejects.toBeTruthy()

    expect(location.href).toBe(FORCED_LOGIN_PATH)
    expect(tokens.has("accessToken") || tokens.has("refreshToken")).toBe(false)
  })

  it("oddiy sessiya tugashi avvalgidek: sababsiz kirish sahifasi", async () => {
    api.defaults.adapter = respondWith(401, { detail: "Invalid or expired token" })
    vi.spyOn(axios, "post").mockImplementation(async (_url, _body, config) => {
      throw refused(401, { detail: "Session revoked", error_code: "SESSION_REVOKED" }, (config ?? {}) as InternalAxiosRequestConfig)
    })

    await expect(api.get("/rooms/")).rejects.toBeTruthy()

    expect(location.href).toBe("/login")
    expect(replace).not.toHaveBeenCalled()
    expect(forcedReasonIn("")).toBeNull()
    expect(forcedReasonIn("?reason=other")).toBeNull()
  })

  it("kirish so'rovidagi 401 — oddiy xato, sahifa almashmaydi", async () => {
    api.defaults.adapter = respondWith(401, FORCED)

    await expect(api.post("/auth/login", {})).rejects.toBeTruthy()

    expect(replace).not.toHaveBeenCalled()
    expect(tokens.get("accessToken")).toBe("acc")
  })
})
