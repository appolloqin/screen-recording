export interface MixedAudio {
  stream: MediaStream
  hasSystemAudio: boolean
  hasMicAudio: boolean
  warnings: string[]
  stop: () => void
}

async function acquireMic(deviceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: { exact: deviceId },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    }
  })
}

/**
 * 将系统音轨与麦克风混到同一个 destination。
 * 任一不可用时降级，并写入 warnings。
 */
export async function mixAudio(opts: {
  screenStream: MediaStream
  wantSystemAudio: boolean
  micDeviceId: string | null
}): Promise<MixedAudio> {
  const warnings: string[] = []
  let systemTrack: MediaStreamTrack | null = opts.screenStream.getAudioTracks()[0] ?? null
  let micStream: MediaStream | null = null
  let hasSystemAudio = false
  let hasMicAudio = false

  if (opts.wantSystemAudio) {
    if (systemTrack) {
      hasSystemAudio = true
    } else {
      warnings.push('系统声音不可用，已跳过')
    }
  } else if (systemTrack) {
    systemTrack.stop()
    systemTrack = null
  }

  if (opts.micDeviceId) {
    try {
      micStream = await acquireMic(opts.micDeviceId)
      hasMicAudio = true
    } catch {
      warnings.push('麦克风不可用，已跳过')
      micStream = null
    }
  }

  if (!hasSystemAudio && !hasMicAudio) {
    if (opts.wantSystemAudio || opts.micDeviceId) {
      warnings.push('音频不可用，已仅录画面')
    }
    return {
      stream: new MediaStream(),
      hasSystemAudio: false,
      hasMicAudio: false,
      warnings,
      stop: () => {
        micStream?.getTracks().forEach((t) => t.stop())
      }
    }
  }

  const audioCtx = new AudioContext()
  await audioCtx.resume()
  const destination = audioCtx.createMediaStreamDestination()

  if (hasSystemAudio && systemTrack) {
    const sysStream = new MediaStream([systemTrack])
    const src = audioCtx.createMediaStreamSource(sysStream)
    const gain = audioCtx.createGain()
    gain.gain.value = 1
    src.connect(gain)
    gain.connect(destination)
  }

  if (hasMicAudio && micStream) {
    const src = audioCtx.createMediaStreamSource(micStream)
    const gain = audioCtx.createGain()
    gain.gain.value = 1
    src.connect(gain)
    gain.connect(destination)
  }

  return {
    stream: destination.stream,
    hasSystemAudio,
    hasMicAudio,
    warnings,
    stop: () => {
      micStream?.getTracks().forEach((t) => t.stop())
      void audioCtx.close()
    }
  }
}
