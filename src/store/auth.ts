import { create } from "zustand";
import { persist } from "zustand/middleware";
import { API_URL } from "@/lib/api";

// CONFIGURATOR — Sozlovchi: mehmonxonaga bog'lanmagan, istalgan mehmonxona va
// filialni tanlab (Navbar → mehmonxona), uni sozlab beradi. Tanlangan
// mehmonxonada administrator kabi ishlaydi; Sozlamalar faqat unga va
// SUPER_ADMIN ga ochiq.
export type Role = "SUPER_ADMIN" | "ADMIN" | "EMPLOYEE" | "CONFIGURATOR";

export interface User {
  id: string;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  user_type: Role;
  hotel_id?: string;
  // Mehmonxona nomi (/auth/me dan) — brauzer tab sarlavhasida ko'rsatiladi
  hotel_name?: string;
  branch_id?: string;
  // Joriy filial nomi: xodimda — o'z filiali, administrator / sozlovchida —
  // tanlagani (filiallar to'liq ajratilgan)
  branch_name?: string | null;
  // Backend `/auth/me` da qaytaradigan ruxsat kodlari (faqat EMPLOYEE uchun to'ladi).
  // `undefined` — profil hali yuklanmagan (eski sessiya).
  permissions?: string[];
  // Ish jadvali — navbarda ish tugashiga qancha qolganini ko'rsatish uchun
  work_hours_per_day?: number;
  work_start?: string;
  work_end?: string;
  // Ish vaqti nazorati (/auth/me dan). Eski serverda kelmaydi — `undefined`
  // "to'silmagan" deb qabul qilinadi.
  // Xodim ish vaqtidan tashqari ham ishlay oladimi (faqat admin belgilaydi)
  allow_outside_work_hours?: boolean;
  // Mehmonxonada "Ish vaqti nazorati" yoqilganmi
  work_hours_enforced?: boolean;
  // Server HOZIR bu xodimning so'rovlarini ish vaqti sababli to'sadimi
  work_hours_blocked?: boolean;
  // Profil sahifasi uchun qo'shimcha maydonlar (/auth/me dan keladi)
  phone?: string | null;
  status?: string;
  last_login_at?: string | null;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  setAuth: (user: User, accessToken: string, refreshToken: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      setAuth: (user, accessToken, refreshToken) => {
        localStorage.setItem("accessToken", accessToken);
        localStorage.setItem("refreshToken", refreshToken);
        set({ user, accessToken, refreshToken, isAuthenticated: true });
      },
      // Profilni (shu jumladan ruxsatlarni) tokenlarga tegmasdan yangilash
      setUser: (user) => set({ user }),
      logout: () => {
        // Server ham bilsin: sessiya yopilmasa, chiqqan xodim Xodimlar sahifasida
        // yana 7 kungacha "tizimga kirgan" bo'lib ko'rinardi. Javob kutilmaydi.
        const token = localStorage.getItem("accessToken");
        if (token) {
          fetch(`${API_URL}/auth/logout`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            keepalive: true,
          }).catch(() => {});
        }
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false });
      },
    }),
    {
      name: "auth-storage",
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
