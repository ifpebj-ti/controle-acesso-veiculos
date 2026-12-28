let epoch = 0;

/** Changes when somebody signs in or out, never with a renewal. */
export const currentSessionEpoch = () => epoch;

export function startSessionEpoch() {
  epoch += 1;
}
