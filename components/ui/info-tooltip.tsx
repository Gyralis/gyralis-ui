"use client"

import { useState } from "react"
import { LuInfo } from "react-icons/lu"

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export function InfoTooltip({
  label,
  message,
}: {
  label: string
  message: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger
          type="button"
          className="p-info-tooltip"
          aria-label={label}
          onClick={(event) => {
            // Keep the explanation open on tap as well as hover and focus.
            event.preventDefault()
            setOpen(true)
          }}
        >
          <LuInfo aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent
          side="top"
          sideOffset={6}
          collisionPadding={12}
          className="max-w-64 text-left"
        >
          {message}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
