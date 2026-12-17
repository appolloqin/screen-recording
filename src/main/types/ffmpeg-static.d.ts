declare module 'ffmpeg-static' {
  /** ffmpeg 可执行文件的绝对路径；不支持的平台为 null */
  const path: string | null
  export default path
}
