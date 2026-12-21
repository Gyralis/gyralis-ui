export const formatShortMonth = (isoDate: string) =>
  new Date(isoDate)
    .toLocaleDateString("en-US", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    })
    .replace(" ", " ’")

export const secondsToTime = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60

  if (hours > 0) {
    return `${hours} hours`
  } else {
    return `${minutes} minutes`
  }
}
