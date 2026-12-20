/** Keep read/modify/write operations on one shared resource in order, even after failure. */
export function createQueue() {
  let tail = Promise.resolve()
  return function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(operation)
    tail = result.then(() => undefined, () => undefined)
    return result
  }
}
