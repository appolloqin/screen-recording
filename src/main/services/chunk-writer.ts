import { createWriteStream, type WriteStream } from 'node:fs'

/**
 * 分片写入器：一个文件一个写流，按 append 的调用顺序写入。
 * 用 wx 打开防止覆盖已有文件。
 */
export class ChunkWriter {
  private readonly stream: WriteStream
  private chain: Promise<void> = Promise.resolve()
  private failure: Error | null = null
  private total = 0

  constructor(private readonly path: string) {
    this.stream = createWriteStream(path, { flags: 'wx' })
    // 打开失败（如 wx 撞名）时 stream 会发 error；没有监听会直接抛，必须接住
    this.stream.on('error', (err) => {
      this.failure = err
    })
  }

  /** 追加一个分片；返回写入后的累计字节数。调用顺序即写入顺序 */
  append(chunk: Uint8Array): Promise<number> {
    this.chain = this.chain.then(() => this.writeOne(chunk))
    return this.chain.then(() => this.total)
  }

  private writeOne(chunk: Uint8Array): Promise<void> {
    if (this.failure) return Promise.reject(this.failure)
    return new Promise((resolve, reject) => {
      this.stream.write(chunk, (err) => {
        if (err) {
          this.failure = err
          reject(err)
        } else {
          this.total += chunk.byteLength
          resolve()
        }
      })
    })
  }

  /** 关闭写流；resolve 时数据已全部落盘 */
  end(): Promise<void> {
    // 之前的写入失败时先销毁写流，避免 fd 泄漏
    this.chain = this.chain.catch(() => {
      this.stream.destroy()
    })
    return this.chain.then(
      () =>
        new Promise<void>((resolve, reject) => {
          if (this.failure) {
            this.stream.destroy()
            reject(this.failure)
            return
          }
          this.stream.end(() => resolve())
        })
    )
  }
}
