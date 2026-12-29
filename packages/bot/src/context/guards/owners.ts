import type { GlyriaClient } from "@glyria/core"
import type { APIApplication, Snowflake } from "discord-api-types/v10"
import { TeamMemberMembershipState, TeamMemberRole } from "discord-api-types/v10"

const key = "glyria:owners"
/** A member removed from the team keeps their access for this time at most. */
const lifetime = 10 * 60_000

const fetchOwners = async (client: GlyriaClient): Promise<Snowflake[]> => {
  const { owner, team } = await client.api.request<APIApplication>({
    method: "GET",
    path: "/applications/@me",
  })
  // The owner of an application of a team is an account made up by Discord.
  if (!team) return owner ? [owner.id] : []
  return team.members
    .filter(({ membership_state: state }) => state === TeamMemberMembershipState.Accepted)
    .filter(({ role, user }) => role !== TeamMemberRole.ReadOnly || user.id === team.owner_user_id)
    .map(({ user }) => user.id)
}

/** Whether a user owns the application, alone or in a team. */
export const isOwner = async (client: GlyriaClient, userId: Snowflake): Promise<boolean> => {
  let owners = await client.store.get<Snowflake[]>(key)
  if (!owners) {
    owners = await fetchOwners(client)
    await client.store.set(key, owners, { ttl: lifetime })
  }
  return owners.includes(userId)
}
