// A countdown uses the local clock, which can run ahead of the RPC's latest block.
export function pollPeriodBoundary(
  check: () => Promise<boolean>,
  exhausted: () => void
) {
  const delays = [1000, 2000, 4000, 8000, 16000]
  let cancelled = false
  let timer: ReturnType<typeof setTimeout>
  async function attempt(index: number) {
    const advanced = await check().catch(() => false)
    if (cancelled || advanced) return
    if (index >= delays.length) return exhausted()
    timer = setTimeout(() => void attempt(index + 1), delays[index])
  }
  void attempt(0)
  return () => {
    cancelled = true
    clearTimeout(timer)
  }
}
