import type { Guild, Snowflake, Structure, User } from "./structures.js"

/** Reads one kind of Discord object. */
export declare abstract class Manager<Item extends Structure> {
  /**
   * Reads an object.
   * @param id - ID of the object
   */
  get(id: Snowflake): Promise<Item | undefined>
}

/** Reads guilds. */
export declare class GuildManager extends Manager<Guild> {
  /**
   * Leaves a guild.
   * @param id - ID of the guild
   */
  leave(id: Snowflake): Promise<void>
}

/** Reads users. */
export declare class UserManager extends Manager<User> {}
