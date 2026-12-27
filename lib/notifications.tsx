"use client"

import type { ReactNode } from "react"
import { sileo } from "sileo"

export type NotificationType = "error" | "info" | "success" | "warning"

export type NotificationLink =
  | { href: string; label: string }
  | { onClick: () => void; label: string }

export interface NotificationOptions {
  title: string
  description?: ReactNode
  type: NotificationType
  duration?: number
  link?: NotificationLink
}

function getDuration(options: NotificationOptions) {
  if (options.duration != null) return options.duration
  if (options.link) return 8_000
  if (options.type === "error") return 7_000
  if (options.type === "success") return 4_000
  return 5_000
}

export function notify(options: NotificationOptions) {
  const { link } = options
  const isExternalLink = link && "href" in link && link.href.startsWith("http")

  return sileo.show({
    title: options.title,
    description: options.description,
    type: options.type,
    duration: getDuration(options),
    styles: isExternalLink
      ? { button: "sileo-external-link-button" }
      : undefined,
    button: link
      ? {
          title: link.label,
          onClick: () => {
            if ("onClick" in link) return link.onClick()
            if (isExternalLink) {
              window.open(link.href, "_blank", "noopener,noreferrer")
              return
            }

            window.location.assign(link.href)
          },
        }
      : undefined,
  })
}

export function dismissNotification(id: string) {
  sileo.dismiss(id)
}

export function clearNotifications() {
  sileo.clear()
}
