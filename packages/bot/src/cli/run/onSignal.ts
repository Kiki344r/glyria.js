/** `npm run` passes on the Ctrl+C that the process already received: these are a single request. */
const sameRequest = 500

/**
 * Handles signals once. Asking again later, such as with a second Ctrl+C, exits at once.
 * @param onForce - Called before exiting at once
 */
export const onSignal = (
  signals: readonly NodeJS.Signals[],
  onFirst: () => void,
  onForce?: () => void,
): void => {
  let first: number | undefined
  const receive = (): void => {
    if (first === undefined) {
      first = performance.now()
      onFirst()
    } else if (performance.now() - first > sameRequest) {
      onForce?.()
      process.exit(130)
    }
  }
  for (const signal of signals) process.on(signal, receive)
}
