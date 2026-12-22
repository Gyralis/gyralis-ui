"use client"

import { useEffect, useId, useState } from "react"
import { isAddress, zeroAddress } from "viem"

import { Input } from "@/components/ui/input"

export function GardensCommunitySettings({
  wallet,
  onConnect,
}: {
  wallet?: string
  onConnect?: () => void
}) {
  const id = useId()
  const key = wallet && "gyralis:gardens:community:" + wallet.toLowerCase()
  const [address, setAddress] = useState("")
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    if (!key) return
    try {
      setAddress(localStorage.getItem(key) ?? "")
    } catch {
      // A membership check also works without persistent browser storage.
    }
  }, [key])

  async function checkMembership() {
    if (!key || pending) return
    const communityAddress = address.trim()
    if (!isAddress(communityAddress) || communityAddress === zeroAddress) {
      setInvalid(true)
      setMessage("Enter a valid community contract address starting with 0x.")
      return
    }
    setPending(true)
    setMessage("")
    try {
      const response = await fetch("/api/gardens/membership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userAddress: wallet, communityAddress }),
      })
      if (!response.ok) throw new Error()
      const { member } = await response.json()
      if (typeof member !== "boolean") throw new Error()
      if (!member) {
        setMessage(
          "No membership found on the supported networks. Check your wallet and community address."
        )
        return
      }
      try {
        localStorage.setItem(key, communityAddress)
        setMessage("Membership confirmed. Community saved in this browser.")
      } catch {
        setMessage("Membership confirmed. Browser storage is unavailable.")
      }
    } catch {
      setMessage("Couldn’t check membership. Please try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        void checkMembership()
      }}
    >
      <label htmlFor={id} className="font-semibold">
        Gardens community address
      </label>
      <Input
        id={id}
        value={address}
        placeholder="0x…"
        className="h-11 min-w-0 font-mono"
        autoComplete="off"
        spellCheck={false}
        disabled={!wallet || pending}
        aria-invalid={invalid}
        aria-describedby={id + "-status"}
        onChange={(event) => {
          setAddress(event.target.value)
          setInvalid(false)
          setMessage("")
        }}
      />
      <p id={id + "-status"} role="status" className="text-sm empty:hidden">
        {message}
      </p>
      {wallet ? (
        <button type="submit" className="p-button" disabled={pending}>
          {pending ? "Checking membership…" : "Check membership"}
        </button>
      ) : (
        <button
          type="button"
          className="p-button"
          disabled={!onConnect}
          onClick={onConnect}
        >
          Connect wallet
        </button>
      )}
      <a
        className="justify-self-center text-primary hover:underline"
        href="https://app.gardens.fund/"
        target="_blank"
        rel="noopener noreferrer"
      >
        Explore Gardens
      </a>
    </form>
  )
}
