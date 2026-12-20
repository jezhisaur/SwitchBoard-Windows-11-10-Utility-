// Keep disk work bounded regardless of directory size. Preserve input order so
// previews and result limits stay deterministic even on a slow or remote disk.
export async function mapLimited<T, R>(
  values: readonly T[], limit: number, run: (value: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(values.length)
  let next = 0
  async function consume(): Promise<void> {
    while (next < values.length) {
      const index = next++
      results[index] = await run(values[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, consume))
  return results
}
