/** 文件名：YYYY-MM-DD_HH-mm-ss_<4位随机十六进制>.webm */
export function recordingFileName(date: Date = new Date(), rand: () => number = Math.random): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(
    date.getMinutes()
  )}-${p(date.getSeconds())}`
  const suffix = Math.floor(rand() * 0x10000)
    .toString(16)
    .padStart(4, '0')
  return `${stamp}_${suffix}.webm`
}

export function rawPathFor(finalPath: string): string {
  return finalPath.replace(/\.webm$/i, '.raw.webm')
}
