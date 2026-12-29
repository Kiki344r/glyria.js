import type {
  APIChannelSelectComponent,
  APIMentionableSelectComponent,
  APIRoleSelectComponent,
  APISelectMenuDefaultValue,
  APIUserSelectComponent,
  ChannelType,
  Snowflake,
} from "discord-api-types/v10"
import { ComponentType, SelectMenuDefaultValueType } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { fail, named } from "../shared/checks.js"
import { toSelectData } from "./selectCommon.js"
import type { SelectOptions } from "./selectCommon.js"
import type { ModalFieldBuilder } from "../modal/modalField.js"

/** Options of {@link userSelect}. */
export interface UserSelectOptions<Id extends string = string> extends SelectOptions<Id> {
  /** IDs of the users selected when the menu appears. */
  defaultUsers?: readonly Snowflake[]
}

/** Options of {@link roleSelect}. */
export interface RoleSelectOptions<Id extends string = string> extends SelectOptions<Id> {
  /** IDs of the roles selected when the menu appears. */
  defaultRoles?: readonly Snowflake[]
}

/** Users and roles together. */
export interface MentionableSelectOptions<Id extends string = string>
  extends UserSelectOptions<Id>, RoleSelectOptions<Id> {}

/** Options of {@link channelSelect}. */
export interface ChannelSelectOptions<Id extends string = string> extends SelectOptions<Id> {
  /** Kinds of channels offered. All of them by default. */
  channelTypes?: readonly ChannelType[]
  /** IDs of the channels selected when the menu appears. */
  defaultChannels?: readonly Snowflake[]
}

const toDefaults = <Type extends SelectMenuDefaultValueType>(
  type: Type,
  ids: readonly Snowflake[] = [],
): APISelectMenuDefaultValue<Type>[] => ids.map((id) => ({ id, type }))

const toEntitySelect = <Type extends SelectMenuDefaultValueType>(
  element: string,
  options: SelectOptions,
  defaults: APISelectMenuDefaultValue<Type>[],
) => {
  const data = toSelectData(element, options)
  const min = options.minValues ?? 1
  const max = options.maxValues ?? 1
  if (defaults.length > 0 && (defaults.length < min || defaults.length > max)) {
    fail(
      element,
      `it has ${defaults.length} default values, \`minValues\` and \`maxValues\` allow from ${min} to ${max}.`,
    )
  }
  return { ...data, default_values: defaults.length > 0 ? defaults : undefined }
}

/**
 * A menu of the users of the server.
 * @example
 * import { actionRow, userSelect } from "@glyria/bot"
 *
 * const row = actionRow(userSelect({ customId: "players", maxValues: 4 }))
 */
export const userSelect = <const Id extends string>(
  options: UserSelectOptions<Id>,
): MessageBuilder<APIUserSelectComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "userSelect" }> =>
  builder(() => {
    const defaults = toDefaults(SelectMenuDefaultValueType.User, options.defaultUsers)
    return compact<APIUserSelectComponent>({
      type: ComponentType.UserSelect,
      ...toEntitySelect(named("User select", options.customId), options, defaults),
    })
  })

/** A menu of the roles of the server. */
export const roleSelect = <const Id extends string>(
  options: RoleSelectOptions<Id>,
): MessageBuilder<APIRoleSelectComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "roleSelect" }> =>
  builder(() => {
    const defaults = toDefaults(SelectMenuDefaultValueType.Role, options.defaultRoles)
    return compact<APIRoleSelectComponent>({
      type: ComponentType.RoleSelect,
      ...toEntitySelect(named("Role select", options.customId), options, defaults),
    })
  })

/** A menu of the users and roles of the server. */
export const mentionableSelect = <const Id extends string>(
  options: MentionableSelectOptions<Id>,
): MessageBuilder<APIMentionableSelectComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "mentionableSelect" }> =>
  builder(() => {
    const defaults = [
      ...toDefaults(SelectMenuDefaultValueType.User, options.defaultUsers),
      ...toDefaults(SelectMenuDefaultValueType.Role, options.defaultRoles),
    ]
    return compact<APIMentionableSelectComponent>({
      type: ComponentType.MentionableSelect,
      ...toEntitySelect(named("Mentionable select", options.customId), options, defaults),
    })
  })

/**
 * A menu of the channels of the server.
 * @example
 * import { actionRow, channelSelect, ChannelType } from "@glyria/bot"
 *
 * const row = actionRow(
 *   channelSelect({ customId: "logs", channelTypes: [ChannelType.GuildText] }),
 * )
 */
export const channelSelect = <const Id extends string>(
  options: ChannelSelectOptions<Id>,
): MessageBuilder<APIChannelSelectComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "channelSelect" }> =>
  builder(() => {
    const defaults = toDefaults(SelectMenuDefaultValueType.Channel, options.defaultChannels)
    return compact<APIChannelSelectComponent>({
      type: ComponentType.ChannelSelect,
      ...toEntitySelect(named("Channel select", options.customId), options, defaults),
      channel_types: options.channelTypes && [...options.channelTypes],
    })
  })
