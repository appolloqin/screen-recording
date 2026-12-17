import type { RecordingState } from '@shared/types'

export type UserAction = 'start' | 'cancel' | 'pause' | 'resume' | 'stop'
export type LifecycleEvent = 'config' | 'started' | 'chunk' | 'finalize' | 'fail'

/** 每个状态下允许的用户操作及其目标状态 */
const USER_TRANSITIONS: Record<RecordingState, Partial<Record<UserAction, RecordingState>>> = {
  idle: { start: 'countdown' },
  countdown: { cancel: 'idle' },
  recording: { pause: 'paused', stop: 'finalizing' },
  paused: { resume: 'recording', stop: 'finalizing' },
  finalizing: {}
}

/** 每个生命周期通道允许的状态 */
const LIFECYCLE_STATES: Record<LifecycleEvent, RecordingState[]> = {
  config: ['countdown'],
  started: ['countdown'],
  chunk: ['recording', 'paused', 'finalizing'],
  finalize: ['recording', 'paused', 'finalizing'],
  fail: ['countdown', 'recording', 'paused', 'finalizing']
}

/** 录制状态机：唯一状态源在主进程，非法操作抛错且不改状态 */
export class RecordingStateMachine {
  state: RecordingState = 'idle'

  dispatch(action: UserAction): RecordingState {
    const next = USER_TRANSITIONS[this.state][action]
    if (!next) throw new Error(`状态 ${this.state} 下不允许操作 ${action}`)
    this.state = next
    return next
  }

  allow(event: LifecycleEvent): boolean {
    return LIFECYCLE_STATES[event].includes(this.state)
  }

  onStarted(): void {
    if (!this.allow('started')) throw new Error(`状态 ${this.state} 下不允许 started`)
    this.state = 'recording'
  }

  onFinalize(): void {
    if (!this.allow('finalize')) throw new Error(`状态 ${this.state} 下不允许 finalize`)
    this.state = 'idle'
  }

  onFail(): void {
    if (!this.allow('fail')) throw new Error(`状态 ${this.state} 下不允许 fail`)
    this.state = 'idle'
  }
}
