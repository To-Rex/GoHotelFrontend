import { useEffect, useState } from "react";
import { Outlet, Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Sidebar } from "./Sidebar";
import { Navbar } from "./Navbar";
import { FaceRequiredGate } from "@/features/auth/components/FaceRequiredGate";
import { ReceiptPrintNotice } from "@/features/reservations/lib/receiptPrinter";
import { AiReminders } from "@/features/assistant/components/AiReminders";
import { FiscalAgent } from "@/features/fiscal/components/FiscalAgent";
import { EmehmonAgent } from "@/features/emehmon/components/EmehmonAgent";
import { useAuthStore } from "@/store/auth";
import { usePermissions } from "@/lib/permissions";
import { LANDING_GATE_ROUTE } from "./LandingRedirect";
import {
  useShiftState,
  shiftRestriction,
  isCashStaff,
  allowedRoutesFor,
  SHIFT_REDIRECT_ROUTE,
} from "@/features/shifts/api/shifts";
import { api } from "@/lib/api";
import { startPresence } from "@/lib/presence";
import { OFF_HOURS_ROUTE, isWorkHoursBlocked } from "@/lib/workHoursBlock";
import { ContextPickerScreen } from "@/features/auth/pages/ContextPickerScreen";
import { needsReloadForToken } from "@/lib/tokenClaims";
import { cn } from "@/lib/utils";
import { useSeo } from "@/lib/seo";
import { tr } from "@/i18n";

// Ekranni to'liq egallashi kerak bo'lgan sahifalar: bu yerda max-w-7xl cheklovi va
// p-6 padding qo'llanmaydi, sahifaning o'zi butun bo'sh joyni boshqaradi.
const FULL_BLEED_ROUTES = ["/booking", "/assistant"];

// Barcha sahifalar to'liq KENGLIKDA ochiladi: scroll va padding odatdagidek,
// markazlash (max-w) cheklovi yo'q — kontent butun bo'sh joyni egallaydi.

// Smena cheklovi paytida ochiq qoladigan sahifalar


export const MainLayout = () => {
  const { isAuthenticated, setUser, user } = useAuthStore();
  const { pathname } = useLocation();
  // Ichki boshqaruv sahifalari qidiruvga chiqmasligi kerak (noindex)
  useSeo({ title: tr("Boshqaruv paneli — GoHotel"), noindex: true });
  const { canRoute } = usePermissions();

  // Smena holati — faqat kassa bilan ishlaydigan xodimlar uchun so'raladi.
  // Ish vaqti tugagan / kassa kesimi kelgan / blok bo'lgan xodim faqat
  // "Mening hisobotim" va "Xarajatlar" sahifalarini ko'radi.
  const { data: shiftState } = useShiftState(isAuthenticated && isCashStaff(user));

  // Mobil (tor ekran) uchun sidebar drawer holati — sahifa almashganda yopiladi
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  // Brauzer tab sarlavhasi — foydalanuvchi mehmonxonasining nomi.
  // SUPER_ADMIN da (yoki nom hali yuklanmagan bo'lsa) "GoHotel" qoladi.
  useEffect(() => {
    // Bir nechta tabda turli filial ochiq bo'lishi mumkin — sarlavhada filial ham
    document.title =
      [user?.hotel_name, user?.branch_name].filter(Boolean).join(" · ") || "GoHotel";
  }, [user?.hotel_name, user?.branch_name]);

  // Ish vaqti nazorati: server shu xodimni HOZIR to'syaptimi. Faqat shu
  // qobiq ochilganda YANGI olingan /auth/me javobiga qaraladi (saqlangan
  // eski qiymatga emas) — kecha kechqurun saqlangan belgi ertalab xodimni
  // bekorga chiqarib yubormasligi uchun.
  const [offHours, setOffHours] = useState(false);

  // Sahifa yangilanganda profilni (ruxsatlarni ham) qayta o'qiymiz — localStorage'dagi
  // eski sessiyada `permissions` bo'lmasligi yoki admin ruxsatlarni o'zgartirgan
  // bo'lishi mumkin. Xatolik bo'lsa e'tiborsiz qoldiramiz: 401 ni api interceptor hal qiladi.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    api
      .get("/auth/me")
      .then(({ data }) => {
        if (cancelled) return;
        setUser(data);
        if (isWorkHoursBlocked(data)) setOffHours(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, setUser]);

  // Faollik signali — xodimlar hisobotidagi online/offline uchun (lib/presence.ts)
  useEffect(() => {
    if (!isAuthenticated) return;
    return startPresence(() => void api.post("/presence/ping").catch(() => {}));
  }, [isAuthenticated]);

  // Administrator xodimni hisobdan chiqarsa, xodim hech narsa bosmasa ham
  // tezda kirish sahifasiga chiqadi: sessiya har 10 soniyada tekshiriladi
  // (yengil so'rov; rad javobini api interceptor hal qiladi). Tab orqa fonda
  // bo'lsa so'ralmaydi — unga qaytilganda darhol tekshiriladi.
  useQuery({
    queryKey: ["sessionAlive"],
    queryFn: () => api.get("/auth/session").then(() => null),
    enabled: isAuthenticated,
    refetchInterval: 10_000,
    retry: false,
  });

  // Boshqa tabda mehmonxona almashtirildi (sozlovchi / tizim ma'muri):
  // token barcha tablar uchun umumiy, shuning uchun bu tab eski mehmonxona
  // nomi ostida yangisining ma'lumotini ko'rsatib (va sozlamani noto'g'ri
  // mehmonxonaga yozib) qolmasligi uchun o'zini qayta yuklaydi.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      const me = useAuthStore.getState().user;
      if (needsReloadForToken(event.key, event.newValue, me?.hotel_id, me?.branch_id ?? null)) {
        window.location.reload();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Ish vaqtidan tashqarida — alohida ochiq sahifaga. U MainLayout'dan
  // tashqarida turadi (aylanma yo'naltirish yo'q) va ish vaqti boshlangach
  // xodimni o'zi qaytaradi. Kassasi ochiq resepshn xodimini server
  // to'smaydi — uning "Davom etish" oqimi avvalgidek ishlaydi.
  if (offHours) {
    return <Navigate to={OFF_HOURS_ROUTE} replace />;
  }

  // Sozlovchi hali mehmonxona tanlamagan — ilovaning boshqa hech bir qismi
  // ochilmaydi (server ham mehmonxonasiz so'rovni rad etadi): avval tanlaydi
  if (user?.user_type === "CONFIGURATOR" && !user.hotel_id) {
    return <ContextPickerScreen />;
  }

  // Ruxsati yo'q sahifaga to'g'ridan-to'g'ri URL orqali kirilsa (yoki xodim
  // ochiq bo'lmagan "/" manzilida turgan bo'lsa) — kirish darvozasiga.
  // U yerdan yon menyudagi birinchi ochiq sahifaga o'tadi, ya'ni oldindan
  // belgilangan sahifa yo'q: administrator menyu tartibini o'zgartirsa,
  // xodim ham o'sha birinchi sahifada turadi.
  if (!canRoute(pathname)) {
    return <Navigate to={LANDING_GATE_ROUTE} replace />;
  }

  // Smena cheklovi: smena ochilmagan, ish vaqti tugagan (davom etilmagan),
  // kunlik kassa kesimi kelgan yoki oldingi smena topshirilmagan — faqat
  // kassa, hisobot va xarajatlar sahifalari ochiq qoladi.
  const restriction = shiftRestriction(user, shiftState);
  if (restriction && !allowedRoutesFor(restriction).includes(pathname)) {
    // Kassa sahifasiga — smenani ochish/topshirish tugmalari o'sha yerda
    return <Navigate to={SHIFT_REDIRECT_ROUTE} replace />;
  }

  const fullBleed = FULL_BLEED_ROUTES.includes(pathname);

  return (
    /* h-dvh: haqiqiy ko'rinadigan balandlik — 100vh brauzer paneli/zoom
       hisobga olinmay pastki qismni kesib qo'yishi mumkin edi */
    <div className="flex h-dvh overflow-hidden bg-background">
      {/* Desktop: doimiy sidebar; mobil: yashirin (drawer orqali ochiladi) */}
      <div className="hidden h-full md:block">
        <Sidebar />
      </div>

      {/* Mobil drawer — qoraytirilgan fon ustida chiqadigan sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/45"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="absolute left-0 top-0 h-full shadow-2xl">
            <Sidebar />
          </div>
        </div>
      )}

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <Navbar onMenuClick={() => setMobileNavOpen(true)} />

        {/* Yuzi yo'q xodimdan uni biriktirishni talab qiladi. Kirish ikki
            bosqichli, lekin yuzi yo'q xodim uchun ikkinchi bosqich
            o'tkazib yuboriladi — ya'ni parolning o'zi yetarli bo'lib
            qoladi. Izoh komponentda. */}
        <FaceRequiredGate />
        {/* To'lovdan keyingi bron cheki natijasi (oyna yopilgandan keyin ham) */}
        <ReceiptPrintNotice />
        {/* Yordamchi rejalari: vaqti kelgan eslatmalar (yordamchi ochiq bo'lsa) */}
        <AiReminders />
        {/* Fiskal modul (E-POS) yoqilgan kassada fiskal navbatni fonda yuboradi */}
        <FiscalAgent />
        {/* E-mehmon (davlat ro'yxati) yoqilgan filialda: kirishdan keyingi eslatma va oynalar */}
        <EmehmonAgent />
        <main
          className={cn(
            "flex-1 min-h-0",
            fullBleed ? "overflow-hidden" : "overflow-y-auto p-3 sm:p-4 md:p-6"
          )}
        >
          {fullBleed ? (
            <Outlet />
          ) : (
            /* min-h-full: sahifa kontenti kam bo'lsa ham butun bo'sh joyni egallaydi */
            <div className="min-h-full">
              <Outlet />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
