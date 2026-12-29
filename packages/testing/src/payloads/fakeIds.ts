/** IDs used by the fake payloads, always the same so that they refer to each other. */
export const fakeIds = {
  /** Bot of a {@link FakeGateway}. Also its application. */
  bot: "100000000000000000",
  guild: "200000000000000000",
  channel: "300000000000000000",
  thread: "350000000000000000",
  message: "400000000000000000",
  user: "500000000000000000",
  role: "600000000000000000",
  interaction: "700000000000000000",
} as const
