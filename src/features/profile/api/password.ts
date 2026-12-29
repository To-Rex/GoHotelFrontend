import { useMutation } from "@tanstack/react-query"

import { api } from "@/lib/api"

// O'z parolini almashtirish. Javob — boshqa qurilmalarda nechta kirish yopilgani.
export const useChangePassword = () =>
  useMutation({
    mutationFn: async (body: { current_password: string; new_password: string }) => {
      const { data } = await api.post<{ other_sessions: number }>("/auth/change-password", body)
      return data.other_sessions
    },
  })
