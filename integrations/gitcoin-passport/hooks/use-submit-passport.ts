import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useAccount } from "wagmi"

import { AddressScoreResponse } from "../utils/types"

export const useSubmitPassport = () => {
  const { address } = useAccount()
  const queryClient = useQueryClient()

  const submitPassportMutation = useMutation({
    mutationFn: async (wallet: typeof address) => {
      if (!wallet) throw new Error("No address provided.")
      const response = await fetch("/api/gitcoin-passport/submit-passport", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          address: wallet,
        }),
      })
      const data = await response.json()
      if (response.ok) {
        if (
          (typeof data?.score !== "string" &&
            typeof data?.score !== "number") ||
          String(data.score).trim() === "" ||
          !Number.isFinite(Number(data.score))
        ) {
          throw new Error("The updated score is unavailable. Please try again.")
        }
        return data as AddressScoreResponse
      }
      if (data?.detail) throw new Error(String(data.detail))
      throw new Error(response.statusText)
    },
    onSuccess: async (data, wallet) => {
      // A pending GET for the previous score must not overwrite this response.
      const queryKey = ["score", wallet]
      await queryClient.cancelQueries({ queryKey, exact: true })
      queryClient.setQueryData(queryKey, data)
    },
  })

  const submitPassport = async () => {
    return await submitPassportMutation.mutateAsync(address)
  }

  return {
    submitPassport,
    isLoading: submitPassportMutation.isPending,
  }
}
