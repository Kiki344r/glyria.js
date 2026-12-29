import type { APIEntitlement, APISubscription } from "discord-api-types/v10"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** What a user or a guild can access changed. */
export interface EntitlementPayload extends EventBase {
  /** Entitlement as sent by Discord. */
  readonly entitlement: APIEntitlement
}

/** The subscription of a user changed. */
export interface SubscriptionPayload extends EventBase {
  /** Subscription as sent by Discord. Use entitlements to know what a user can access. */
  readonly subscription: APISubscription
}

/** Events about purchases. */
export interface MonetizationEvents {
  /** A user or a guild can access something they bought, or got for free. */
  entitlementCreate: EntitlementPayload
  /** An entitlement changed. For a subscription, it gives the date of its end. */
  entitlementUpdate: EntitlementPayload
  /** An entitlement was refunded or removed. Not sent when it expires. */
  entitlementDelete: EntitlementPayload
  /** A subscription was created. It is not always active yet. */
  subscriptionCreate: SubscriptionPayload
  /** A subscription changed. */
  subscriptionUpdate: SubscriptionPayload
  /** A subscription was deleted. */
  subscriptionDelete: SubscriptionPayload
}

const buildEntitlement = (entitlement: APIEntitlement) => ({ entitlement })
const buildSubscription = (subscription: APISubscription) => ({ subscription })

export const monetizationEvents: EventDefinitions<
  | "ENTITLEMENT_CREATE"
  | "ENTITLEMENT_UPDATE"
  | "ENTITLEMENT_DELETE"
  | "SUBSCRIPTION_CREATE"
  | "SUBSCRIPTION_UPDATE"
  | "SUBSCRIPTION_DELETE"
> = {
  ENTITLEMENT_CREATE: { intents: [], build: buildEntitlement },
  ENTITLEMENT_UPDATE: { intents: [], build: buildEntitlement },
  ENTITLEMENT_DELETE: { intents: [], build: buildEntitlement },
  SUBSCRIPTION_CREATE: { intents: [], build: buildSubscription },
  SUBSCRIPTION_UPDATE: { intents: [], build: buildSubscription },
  SUBSCRIPTION_DELETE: { intents: [], build: buildSubscription },
}
