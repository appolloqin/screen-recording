/** remux 修时长：ffmpeg -i in.webm -c copy out.webm */
export function buildRemuxArgs(input: string, output: string): string[] {
  return ['-y', '-i', input, '-c', 'copy', output]
}

/** 导出 MP4：显式指定 BT.601 输入、BT.709 输出（Chromium 把 canvas RGB 转 YUV 用 BT.601） */
export function buildExportArgs(input: string, output: string, hasAudio: boolean): string[] {
  const args = [
    '-y',
    '-i',
    input,
    '-progress',
    'pipe:1',
    '-vf',
    'scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=tv:out_range=tv,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '23',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709'
  ]
  if (hasAudio) args.push('-c:a', 'aac', '-b:a', '128k')
  else args.push('-an')
  args.push('-movflags', '+faststart', output)
  return args
}

/** 解析 ffmpeg stderr 的 Duration: 00:00:40.12，返回毫秒 */
export function parseFfmpegDuration(stderr: string): number | null {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) return null
  return Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000)
}

/** 解析 -progress 的 out_time 行（HH:MM:SS.micro）。不解析 out_time_ms：它的单位是微秒，是 ffmpeg 的命名坑 */
export function parseProgressTime(line: string): number | null {
  const m = line.match(/^out_time=(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) return null
  return Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000)
}

export function isProgressEnd(line: string): boolean {
  return line.trim() === 'progress=end'
}
