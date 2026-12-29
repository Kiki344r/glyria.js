// Client
export type { ClientOptions } from "./client/clientOptions.js"
export type { EventListener } from "./client/eventEmitter.js"
export { GlyriaClient } from "./client/glyriaClient.js"
export type { ClientStatus } from "./client/glyriaClient.js"
export type { IntentName } from "./client/intents.js"
export type { ActivityOptions, PresenceOptions } from "./client/presence.js"
export { resolveToken } from "./client/token.js"

// Events
export type { ClientEventName, ClientEvents, ErrorPayload } from "./events/clientEvents.js"
export type { ChannelEventBase, EventBase } from "./events/dispatchTypes.js"
export type {
  AutoModerationEvents,
  AutoModerationRulePayload,
} from "./events/definitions/autoModerationEvents.js"
export type { ChannelEvents, VoiceChannelInfo } from "./events/definitions/channelEvents.js"
export type {
  CommunityEvents,
  ScheduledEventPayload,
  ScheduledEventUserPayload,
  SoundboardPayload,
  SoundPayload,
} from "./events/definitions/communityEvents.js"
export type { GuildEvents } from "./events/definitions/guildEvents.js"
export type {
  IntegrationEvents,
  IntegrationPayload,
} from "./events/definitions/integrationEvents.js"
export type { BanPayload, MemberEvents } from "./events/definitions/memberEvents.js"
export type {
  MessageEvents,
  MessageIdPayload,
  PollVotePayload,
  ReactionPayload,
} from "./events/definitions/messageEvents.js"
export type {
  EntitlementPayload,
  MonetizationEvents,
  SubscriptionPayload,
} from "./events/definitions/monetizationEvents.js"
export type { ShardEvents } from "./events/definitions/shardEvents.js"
export type { ThreadEvents } from "./events/definitions/threadEvents.js"
export type { StagePayload, VoiceEvents } from "./events/definitions/voiceEvents.js"

// Structures
export { Attachment } from "./structures/attachment.js"
export { Emoji } from "./structures/emoji.js"
export type { EmojiInput } from "./structures/emoji.js"
export { Guild } from "./structures/guild.js"
export type { GuildData } from "./structures/guild.js"
export { GuildRef } from "./structures/guildRef.js"
export type { ImageOptions } from "./structures/image.js"
export { Member } from "./structures/member.js"
export type { MemberData } from "./structures/member.js"
export { Message } from "./structures/message.js"
export type { MessageData, MessageReaction, MessageReference } from "./structures/message.js"
export { Role } from "./structures/role.js"
export { Structure } from "./structures/structure.js"
export { User } from "./structures/user.js"
export { Webhook } from "./structures/webhook.js"
export type { WebhookData } from "./structures/webhook.js"
export { WebhookRef } from "./structures/webhookRef.js"
export type { WebhookMessageLocation, WebhookMessageOptions } from "./structures/webhookRef.js"

// Channels
export { CategoryChannel } from "./structures/channels/categoryChannel.js"
export { Channel } from "./structures/channels/channel.js"
export type { ChannelData } from "./structures/channels/channel.js"
export type {
  CategoryChannelData,
  DMChannelData,
  ForumChannelData,
  GuildChannelData,
  TextChannelData,
  ThreadChannelData,
  VoiceChannelData,
} from "./structures/channels/channelData.js"
export { ChannelRef } from "./structures/channels/channelRef.js"
export { createChannel } from "./structures/channels/createChannel.js"
export type {
  AnyChannel,
  GuildBasedChannel,
  SendableChannel,
} from "./structures/channels/createChannel.js"
export { DMChannel } from "./structures/channels/dmChannel.js"
export { ForumChannel } from "./structures/channels/forumChannel.js"
export type { CreatePostOptions } from "./structures/channels/forumChannel.js"
export { GuildChannel } from "./structures/channels/guildChannel.js"
export type { PermissionOverwriteOptions } from "./structures/channels/guildChannel.js"
export { OtherChannel } from "./structures/channels/otherChannel.js"
export type { OtherChannelData } from "./structures/channels/otherChannel.js"
export { TextChannel } from "./structures/channels/textChannel.js"
export type { CreateThreadOptions } from "./structures/channels/textChannel.js"
export { ThreadChannel } from "./structures/channels/threadChannel.js"
export { VoiceChannel } from "./structures/channels/voiceChannel.js"

// Managers
export { CacheView } from "./managers/cacheView.js"
export { ChannelManager } from "./managers/channelManager.js"
export type {
  CreateChannelOptions,
  CreatedChannels,
  EditChannelOptions,
  EditThreadOptions,
  ThreadAutoArchiveMinutes,
} from "./managers/channelOptions.js"
export { GuildChannelManager } from "./managers/guildChannelManager.js"
export { GuildManager } from "./managers/guildManager.js"
export { Manager } from "./managers/manager.js"
export { MemberManager } from "./managers/memberManager.js"
export type {
  Ban,
  BanOptions,
  EditMemberOptions,
  FetchMembersOptions,
} from "./managers/memberManager.js"
export { MessageManager } from "./managers/messageManager.js"
export type {
  FetchMessagesOptions,
  FetchReactionsOptions,
  StartThreadOptions,
} from "./managers/messageManager.js"
export { RoleManager } from "./managers/roleManager.js"
export type { RoleOptions } from "./managers/roleManager.js"
export { UserManager } from "./managers/userManager.js"
export { WebhookManager } from "./managers/webhookManager.js"
export type { CreateWebhookOptions, EditWebhookOptions } from "./managers/webhookManager.js"

// Messages and interactions
export { InteractionResponder } from "./interactions/interactionResponder.js"
export type {
  AutocompleteChoice,
  InteractionKey,
  InteractionMessageOptions,
} from "./interactions/interactionResponder.js"
export type { AllowedMentions } from "./messages/allowedMentions.js"
export { toEditMessageRequest, toMessageRequest } from "./messages/messageBody.js"
export type { MessageRequest } from "./messages/messageBody.js"
export type {
  MessageFile,
  MessageFileFromData,
  MessageFileFromPath,
  MessageFileSettings,
} from "./messages/messageFiles.js"
export { checkComponents } from "./messages/messageLimits.js"
export type {
  EditMessageOptions,
  Encodable,
  MessageContentOptions,
  MessageOptions,
} from "./messages/messageOptions.js"
export { Permissions, toPermissionBitfield } from "./permissions/permissions.js"
export type { PermissionInput, PermissionName } from "./permissions/permissions.js"

// Contracts of the gateway, the API, the cache and the store
export { memberCacheId } from "./cache/cache.js"
export type { Cache, CacheEntries, CacheKind } from "./cache/cache.js"
export type {
  Gateway,
  GatewayCommand,
  GatewayConnectOptions,
  GatewayEvent,
  GatewayHandlers,
  GatewaySession,
} from "./gateway/gateway.js"
export { GatewayFatalError } from "./gateway/gatewayFatalError.js"
export type { Rest, RestFile, RestMethod, RestQueryValue, RestRequest } from "./rest/rest.js"
export { RestError } from "./rest/restError.js"
export type { RestErrorOptions, RestFieldError } from "./rest/restError.js"
export { FileStore } from "./store/fileStore.js"
export { MemoryStore } from "./store/memoryStore.js"
export type { Store, StoreSetOptions } from "./store/store.js"

// Numbers of Discord used by this API, so that bots do not need another package
export { ChannelType, GatewayOpcodes, MessageFlags, MessageType } from "discord-api-types/v10"
