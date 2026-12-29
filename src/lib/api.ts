import axios from "axios";

// Backend manzili FAQAT .env dan olinadi (VITE_API_URL) — kodda qattiq
// yozilgan domen yo'q. Standart qiymat nisbiy "/api/v1": frontend va backend
// bitta domenda (gohotels.uz, /api yo'li backendga) — CORS ham kerak emas.
// Dev rejimida ham shu nisbiy yo'l ishlaydi: vite dev-server proxy'si uni
// VITE_API_BASE dagi serverga uzatadi (vite.config.ts).
export const API_URL = import.meta.env.VITE_API_URL || "/api/v1";

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});
import {
  CLIENT_ERRORS_PATH,
  flushClientFailures,
  recordClientFailure,
} from "./clientErrors";
import { getDeviceId } from "./deviceId";
import { forcedLoginPath, forcedReasonOf } from "./forcedLogout";
import { HOTEL_BLOCK_MESSAGE_KEY, isHotelBlockCode } from "./hotelBlock";
import {
  isOutsideWorkHoursResponse,
  redirectToOffHours,
  rememberWorkHoursBlockMessage,
} from "./workHoursBlock";

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("accessToken");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // Qurilma identifikatori — kirish faqat administrator tasdiqlagan
    // qurilmadan mumkin. Har so'rovda yuboriladi: login uchun majburiy,
    // qolganlarida server e'tibor bermaydi.
    const deviceId = getDeviceId();
    if (deviceId) {
      config.headers["X-Device-Id"] = deviceId;
    }
    // Javob kelmasa, qancha kutilgani ma'lum bo'lsin (clientErrors.ts)
    (config as { _startedAt?: number })._startedAt = Date.now();
    return config;
  },
  (error) => Promise.reject(error)
);

// Bu yo'llardagi 401 "sessiya tugadi" emas — noto'g'ri parol/yuz kabi ODDIY
// xato: refresh urinilmaydi va sahifa qayta yuklanmaydi (xato formada ko'rinadi)
const AUTH_PATHS = ["/auth/login", "/auth/refresh", "/auth/face/"];

/* BAZA ZIDDIYATI (409 DB_CONFLICT) — AVTOMATIK QAYTA URINISH.

   Server bu kodni faqat tranzaksiya BUTUNLAY bekor qilinganda qaytaradi
   (deadlock, ketma-ketlik, qulf yoki so'rov vaqti): hech narsa saqlanmagan,
   shuning uchun o'sha so'rovni aynan qaytarish xavfsiz — bron ikki marta
   yaratilmaydi, to'lov ikki marta yozilmaydi. Xodim "qaytadan urinib
   ko'ring" oynasini ko'rmaydi: so'rov qisqa tanaffusdan keyin o'zi qaytadan
   ketadi; urinishlar tugasa xato avvalgidek ko'rsatiladi. Boshqa 409 lar
   (masalan, "xona band") — haqiqiy javob, qaytarilmaydi. */
export const DB_CONFLICT_CODE = "DB_CONFLICT";
export const dbConflictRetry = { attempts: 2, delayMs: 400 };
export const isDbConflictResponse = (status?: number, code?: unknown): boolean =>
  status === 409 && code === DB_CONFLICT_CODE;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* SERVERGA YETIB BORMAGAN SO'ROVLAR.

   Javob umuman kelmasa (internet uzildi, ulanish kesildi), server bundan
   bexabar qoladi. Bunday so'rov brauzerda eslab qolinadi va aloqa borligi
   ma'lum bo'lishi bilan (istalgan muvaffaqiyatli javob yoki "online"
   hodisasi) serverga alohida xabar qilinadi — panel jurnalida «Yetib
   kelmagan» bo'lib ko'rinadi. Batafsil: clientErrors.ts */
const reportClientFailures = () =>
  void flushClientFailures((report) => api.post(CLIENT_ERRORS_PATH, report));
if (typeof window !== "undefined" && window.addEventListener) {
  // "online" hodisasi tarmoq hali to'liq tayyor bo'lmasdan keladi — darhol
  // yuborilgan xabar yana uzilib, keyingi urinish tanaffusga tushib qolardi
  window.addEventListener("online", () => setTimeout(reportClientFailures, 3000));
}

api.interceptors.response.use(
  (response) => {
    reportClientFailures();
    return response;
  },
  async (error) => {
    if (!error.response) recordClientFailure(error);
    const originalRequest = error.config;
    const url = String(originalRequest?.url || "");
    const isAuthPath = AUTH_PATHS.some((p) => url.includes(p));

    /* QURILMA RUXSATI BEKOR QILINGAN.

       Administrator qurilmani taqiqlasa yoki ro'yxatdan o'chirsa, ochiq
       sessiya darhol to'xtashi kerak — aks holda xodim token muddatigacha
       ishlab yuraverardi. Server buni har so'rovda tekshiradi va 403
       qaytaradi.

       Sessiya tozalanadi va sabab ko'rsatiladigan sahifaga o'tiladi.
       O'chirilgan qurilma esa kirish sahifasiga: u yerda qurilma yangi
       sifatida qayta ro'yxatga tushadi. */
    const deviceCode = error.response?.data?.error_code;
    if (
      error.response?.status === 403 &&
      (deviceCode === "DEVICE_REVOKED" ||
        deviceCode === "DEVICE_BLOCKED" ||
        deviceCode === "DEVICE_PENDING") &&
      !isAuthPath
    ) {
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
      const target =
        deviceCode === "DEVICE_REVOKED"
          ? "/login"
          : `/device-pending?code=${deviceCode}`;
      // Qayta-qayta yo'naltirmaslik uchun: allaqachon o'sha sahifada
      // bo'lsak tegmaymiz
      if (!window.location.pathname.startsWith(target.split("?")[0])) {
        window.location.replace(target);
      }
      return Promise.reject(error);
    }

    /* SESSIYA MAJBURAN YOPILGAN.

       Administrator xodimni hisobdan chiqargan yoki xodim parolini boshqa
       qurilmada almashtirgan: server har so'rovga 401 va sabab kodini
       qaytaradi. Token yangilashga urinilmaydi (u ham rad etiladi):
       sessiya tozalanadi va kirish sahifasida sababi ko'rsatiladi. */
    const forced = forcedReasonOf(error.response?.status, error.response?.data?.error_code);
    if (forced && !isAuthPath) {
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
      if (!window.location.pathname.startsWith("/login")) {
        window.location.replace(forcedLoginPath(forced));
      }
      return Promise.reject(error);
    }

    /* MEHMONXONA XIZMATI TO'XTATILGAN.

       Panel obyektni to'xtatsa, server har bir so'rovga 403 va
       `HOTEL_INACTIVE` (yoki `HOTEL_SUSPENDED`) qaytaradi. Ilgari bu
       oddiy xato sifatida yutilardi: so'rovlar bittalab yiqilar, ekran
       esa cheksiz skelet holatida qolib, dastur buzilgandek ko'rinardi.

       Sessiya TOZALANMAYDI — xizmat tiklangach xodim o'sha yerdan ishini
       davom ettiradi. Serverning matni sahifada ko'rsatish uchun
       saqlanadi: to'liq qayta yuklashda router state yo'qoladi. */
    const hotelCode = error.response?.data?.error_code;
    if (
      error.response?.status === 403 &&
      isHotelBlockCode(hotelCode) &&
      !isAuthPath
    ) {
      const detail = error.response?.data?.detail;
      if (typeof detail === "string" && detail) {
        try {
          sessionStorage.setItem(HOTEL_BLOCK_MESSAGE_KEY, detail);
        } catch {
          /* Shaxsiy rejimda saqlash taqiqlangan bo'lishi mumkin —
             sahifada umumiy matn baribir ko'rinadi */
        }
      }
      if (!window.location.pathname.startsWith("/service-stopped")) {
        window.location.replace(`/service-stopped?code=${hotelCode}`);
      }
      return Promise.reject(error);
    }

    /* ISH VAQTIDAN TASHQARIDA.

       Mehmonxonada "Ish vaqti nazorati" yoqilgan bo'lsa, server ish vaqti
       tugagan xodimning so'rovlariga 403 va `OUTSIDE_WORK_HOURS` qaytaradi.
       Kassasi ochiq resepshn xodimini server to'smaydi — u avvalgidek
       "Davom etish" bilan ishlaydi, shuning uchun bu shoxga tushmaydi.

       Sessiya TOZALANMAYDI — ish vaqti boshlangach xodim o'sha yerdan
       davom ettiradi. Serverning matni sahifada ko'rsatish uchun
       saqlanadi: to'liq qayta yuklashda router state yo'qoladi. Ekranda
       oyna ochiq bo'lsa (masalan, smena topshirilgach kassa hisoboti) —
       o'tish u yopilguncha kutadi (workHoursBlock.ts). */
    if (
      isOutsideWorkHoursResponse(
        error.response?.status,
        error.response?.data?.error_code
      ) &&
      !isAuthPath
    ) {
      rememberWorkHoursBlockMessage(error.response?.data?.detail);
      redirectToOffHours();
      return Promise.reject(error);
    }

    if (
      originalRequest &&
      isDbConflictResponse(error.response?.status, error.response?.data?.error_code)
    ) {
      const attempt = originalRequest._conflictRetries ?? 0;
      if (attempt < dbConflictRetry.attempts) {
        originalRequest._conflictRetries = attempt + 1;
        await sleep(dbConflictRetry.delayMs * (attempt + 1));
        return api(originalRequest);
      }
    }

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthPath) {
      originalRequest._retry = true;
      try {
        const refreshToken = localStorage.getItem("refreshToken");
        if (!refreshToken) throw new Error("No refresh token");

        const { data } = await axios.post(`${API_URL}/auth/refresh`, { refresh_token: refreshToken });
        localStorage.setItem("accessToken", data.access_token);
        // Server har yangilashda eski sessiyani yopib YANGI refresh token
        // beradi — u saqlanmasa keyingi yangilash "sessiya yopilgan" bilan
        // tugab, foydalanuvchi tizimdan chiqib ketardi
        if (data.refresh_token) localStorage.setItem("refreshToken", data.refresh_token);

        originalRequest.headers.Authorization = `Bearer ${data.access_token}`;
        return api(originalRequest);
      } catch (err) {
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        // Login sahifasida turgan bo'lsak qayta yuklash shart emas
        if (!window.location.pathname.startsWith("/login")) {
          // Access token eskirgan bo'lsa, sessiya majburan yopilgani shu yerda ma'lum bo'ladi
          const refused = axios.isAxiosError(err) ? err.response : undefined;
          const reason = forcedReasonOf(refused?.status, refused?.data?.error_code);
          window.location.href = reason ? forcedLoginPath(reason) : "/login";
        }
        return Promise.reject(err);
      }
    }
    return Promise.reject(error);
  }
);
