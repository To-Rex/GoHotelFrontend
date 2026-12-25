import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"

/* Hostes — /hostess/ endpointlari.

   Hostes uch narsani tasdiqlaydi: mijoz kirdi, mijoz chiqdi, xona tozalandi.
   Har biri alohida ruxsat (hostess.check_in / check_out / room_clean) —
   server `can` da qaysilari ochiqligini aytadi. Javoblarda summa yo'q:
   `has_debt` faqat ha/yo'q. */

export interface HostessStay {
  reservation_id: string
  reservation_number: string
  room_id: string
  room_number: string
  room_status: string
  guest_name: string | null
  /** Kattalar + bolalar */
  guests: number
  booking_type: string
  check_in_date: string
  check_out_date: string
  /** Mahalliy "devor soati" (zonasiz) */
  check_in_datetime: string | null
  check_out_datetime: string | null
}

export interface HostessArrival extends HostessStay {
  /** Xona bron uchun tayyor (RESERVED) — aks holda kirishni tasdiqlab bo'lmaydi */
  ready: boolean
}

export interface HostessGuest extends HostessStay {
  expected_checkout: string
  minutes_until_checkout: number
  is_overdue: boolean
  has_debt: boolean
}

export interface HostessRoom {
  room_id: string
  room_number: string
  room_status: string
  /** null — xonaning ochiq tozalash vazifasi yo'q */
  task_status: "OPEN" | "IN_PROGRESS" | null
  progress: number | null
  cleaner_name: string | null
  started_at: string | null
}

export interface HostessBoard {
  can: { check_in: boolean; check_out: boolean; room_clean: boolean }
  arrivals: HostessArrival[]
  in_house: HostessGuest[]
  cleaning: HostessRoom[]
}

export type HostessAction = "arrived" | "departed" | "cleaned"

export interface HostessResult {
  room_number: string | null
  /** Faqat "departed": to'lanmagan hisob bor — qabulxonaga xabar ketgan */
  has_debt?: boolean
}

export const HOSTESS_BOARD_KEY = ["hostessBoard"]

export const useHostessBoard = () =>
  useQuery({
    queryKey: HOSTESS_BOARD_KEY,
    queryFn: async () => (await api.get<HostessBoard>("/hostess/board")).data,
    // Qabulxona va farrosh ham shu ro'yxatni o'zgartiradi — o'zi yangilanib tursin
    refetchInterval: 30_000,
  })

export const useHostessAction = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ action, id }: { action: HostessAction; id: string }) => {
      const url =
        action === "cleaned"
          ? `/hostess/rooms/${id}/cleaned`
          : `/hostess/reservations/${id}/${action}`
      return (await api.post<HostessResult>(url)).data
    },
    // Rad etilganda ham ro'yxat eskirgan (kimdir ulgurib o'zgartirgan)
    onSettled: () => {
      for (const key of [HOSTESS_BOARD_KEY, ["reservations"], ["rooms"], ["housekeepingTasks"]]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
    },
  })
}
