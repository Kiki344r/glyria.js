import type {
  APIAutoModerationAction,
  APIAutoModerationRule,
  AutoModerationRuleTriggerType,
  Snowflake,
} from "discord-api-types/v10"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** An automatic moderation rule changed. */
export interface AutoModerationRulePayload extends EventBase {
  readonly guildId: Snowflake
  /** Rule as sent by Discord. */
  readonly rule: APIAutoModerationRule
}

/** Events about automatic moderation. They need the `ManageGuild` permission. */
export interface AutoModerationEvents {
  /** An automatic moderation rule was created. Needs the `ManageGuild` permission. */
  autoModerationRuleCreate: AutoModerationRulePayload
  /** An automatic moderation rule changed. Needs the `ManageGuild` permission. */
  autoModerationRuleUpdate: AutoModerationRulePayload
  /** An automatic moderation rule was deleted. Needs the `ManageGuild` permission. */
  autoModerationRuleDelete: AutoModerationRulePayload
  /** An automatic moderation rule acted on a user. Needs the `ManageGuild` permission. */
  autoModerationActionExecution: EventBase & {
    readonly guildId: Snowflake
    readonly userId: Snowflake
    readonly ruleId: Snowflake
    readonly ruleTriggerType: AutoModerationRuleTriggerType
    /** Action as sent by Discord. */
    readonly action: APIAutoModerationAction
    readonly channelId: Snowflake | undefined
    /** `undefined` when the message was blocked. */
    readonly messageId: Snowflake | undefined
    /** Message sent by Discord to alert the moderators. */
    readonly alertMessageId: Snowflake | undefined
    /** Text written by the user. Empty without the `MessageContent` intent. */
    readonly content: string
    /** Word or phrase of the rule that matched. */
    readonly matchedKeyword: string | undefined
    /** Part of the text that matched. `undefined` without the `MessageContent` intent. */
    readonly matchedContent: string | undefined
  }
}

const buildRule = (rule: APIAutoModerationRule) => ({ guildId: rule.guild_id, rule })

export const autoModerationEvents: EventDefinitions<
  | "AUTO_MODERATION_RULE_CREATE"
  | "AUTO_MODERATION_RULE_UPDATE"
  | "AUTO_MODERATION_RULE_DELETE"
  | "AUTO_MODERATION_ACTION_EXECUTION"
> = {
  AUTO_MODERATION_RULE_CREATE: { intents: ["AutoModerationConfiguration"], build: buildRule },
  AUTO_MODERATION_RULE_UPDATE: { intents: ["AutoModerationConfiguration"], build: buildRule },
  AUTO_MODERATION_RULE_DELETE: { intents: ["AutoModerationConfiguration"], build: buildRule },
  AUTO_MODERATION_ACTION_EXECUTION: {
    intents: ["AutoModerationExecution"],
    build: (data) => ({
      guildId: data.guild_id,
      userId: data.user_id,
      ruleId: data.rule_id,
      ruleTriggerType: data.rule_trigger_type,
      action: data.action,
      channelId: data.channel_id,
      messageId: data.message_id,
      alertMessageId: data.alert_system_message_id,
      content: data.content ?? "",
      matchedKeyword: data.matched_keyword ?? undefined,
      matchedContent: data.matched_content || undefined,
    }),
  },
}
