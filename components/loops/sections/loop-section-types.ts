export type SectionState<T> =
  | { status: "loading"; message?: string }
  | { status: "ready"; data: T }
  | { status: "refreshing"; data: T }
  | { status: "error"; message: string; retry?: () => void }

export type LoopActionStatus =
  | "checking"
  | "enter"
  | "entering"
  | "entered"
  | "active"
  | "claimable"
  | "claiming"
  | "claimed"
  | "error"
  | "unavailable"

export interface LoopActionTooltip {
  title: string
  description?: string
}

export interface LoopActionViewModel {
  status: LoopActionStatus
  label: string
  amountLabel?: string
  disabled: boolean
  isPending: boolean
  progress?: {
    stage: "checkingEligibility" | "awaitingWallet" | "confirming"
    transactionUrl?: string
  }
  presentation?: "button" | "neutral" | "success"
  tooltip?: LoopActionTooltip
  execute: () => void | Promise<void>
}

export interface LoopDistributionViewData {
  animation?: PeriodRewardAnimationViewModel
  balanceDetail?: string
  balanceDetailLabel: string
  detail?: string
  isLoading?: boolean
  labelDetail?: string
  tooltip: string
  value: string
  valueMuted?: boolean
  valueUnit?: string
}

export interface PeriodRewardAnimationViewModel {
  enabled: boolean
  estimatedPeriodPayout: bigint
  periodLengthSeconds: bigint
  periodStartSeconds: bigint
  tokenDecimals: number
}

export interface LoopPeriodViewData {
  nextPeriodStart?: bigint
  checkPeriod?: () => Promise<boolean>
  onCountdownComplete?: () => void | Promise<void>
  timerTitle: string
}
