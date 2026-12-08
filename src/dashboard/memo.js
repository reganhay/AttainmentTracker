/**
 * Remember a function's last result (Stage 5 performance). The dashboard is
 * rebuilt on every key press; with 20,000 rows, filtering and counting again
 * when nothing they depend on has changed would make typing slow.
 * Arguments are compared with ===, so pass the same arrays and objects.
 */
export function memoLast(fn) {
  let lastArgs = null;
  let lastValue;
  return (...args) => {
    if (lastArgs && lastArgs.length === args.length && args.every((a, i) => a === lastArgs[i])) return lastValue;
    lastValue = fn(...args);
    lastArgs = args;
    return lastValue;
  };
}
