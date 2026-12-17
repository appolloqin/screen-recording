import { describe, it, expect } from 'vitest'
import { RecordingStateMachine } from '../../src/main/services/state-machine'

describe('RecordingStateMachine 用户操作', () => {
  it('idle → countdown → idle', () => {
    const sm = new RecordingStateMachine()
    expect(sm.state).toBe('idle')
    expect(sm.dispatch('start')).toBe('countdown')
    expect(sm.dispatch('cancel')).toBe('idle')
  })

  it('countdown → recording → paused → recording → finalizing', () => {
    const sm = new RecordingStateMachine()
    sm.dispatch('start')
    sm.onStarted()
    expect(sm.state).toBe('recording')
    expect(sm.dispatch('pause')).toBe('paused')
    expect(sm.dispatch('resume')).toBe('recording')
    expect(sm.dispatch('stop')).toBe('finalizing')
  })

  it('paused 可以直接 stop', () => {
    const sm = new RecordingStateMachine()
    sm.dispatch('start')
    sm.onStarted()
    sm.dispatch('pause')
    expect(sm.dispatch('stop')).toBe('finalizing')
  })

  it('finalize 和 fail 都回到 idle', () => {
    const a = new RecordingStateMachine()
    a.dispatch('start')
    a.onStarted()
    a.dispatch('stop')
    a.onFinalize()
    expect(a.state).toBe('idle')

    const b = new RecordingStateMachine()
    b.dispatch('start')
    b.onStarted()
    b.onFail()
    expect(b.state).toBe('idle')
  })

  it('非法操作抛错且不改状态', () => {
    const sm = new RecordingStateMachine()
    expect(() => sm.dispatch('pause')).toThrow()
    expect(sm.state).toBe('idle')
    sm.dispatch('start')
    expect(() => sm.dispatch('pause')).toThrow()
    expect(() => sm.dispatch('resume')).toThrow()
    expect(sm.state).toBe('countdown')
  })
})

describe('RecordingStateMachine 生命周期通道', () => {
  it('config 和 started 只在 countdown 允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('config')).toBe(false)
    expect(sm.allow('started')).toBe(false)
    expect(() => sm.onStarted()).toThrow()
    sm.dispatch('start')
    expect(sm.allow('config')).toBe(true)
    expect(sm.allow('started')).toBe(true)
  })

  it('chunk 在 recording / paused / finalizing 允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('chunk')).toBe(false)
    sm.dispatch('start')
    sm.onStarted()
    expect(sm.allow('chunk')).toBe(true)
    sm.dispatch('pause')
    expect(sm.allow('chunk')).toBe(true)
    sm.dispatch('stop')
    expect(sm.allow('chunk')).toBe(true)
  })

  it('fail 在 countdown 及之后都允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('fail')).toBe(false)
    sm.dispatch('start')
    expect(sm.allow('fail')).toBe(true)
  })

  it('finalize 在 idle 不允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('finalize')).toBe(false)
    expect(() => sm.onFinalize()).toThrow()
  })
})
