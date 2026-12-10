"use client"

import { SeasonHeader } from "./season-panels"

export function SeasonPreview({
  pageHeader = false,
  title,
}: {
  pageHeader?: boolean
  title?: string
}) {
  return <SeasonHeader pageHeader={pageHeader} title={title} />
}
