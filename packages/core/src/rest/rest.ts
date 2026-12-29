/** HTTP methods of the Discord API. */
export type RestMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"

/** Value of a query parameter. `undefined` leaves the parameter out. */
export type RestQueryValue = string | number | boolean | undefined

/** A file to upload. */
export interface RestFile {
  /** Name shown on Discord, with its extension. */
  name: string
  /** Content of the file. */
  data: Uint8Array
  /** MIME type, such as `image/png`. */
  contentType?: string
  /** Form field. Defaults to `files[n]`, which every message endpoint expects. */
  field?: string
}

/** A call to the Discord API. */
export interface RestRequest {
  method: RestMethod
  /** Path without the version, such as `/channels/123/messages`. */
  path: string
  /** Query parameters. An array repeats the parameter. */
  query?: Readonly<Record<string, RestQueryValue | readonly RestQueryValue[]>>
  /** JSON body. Sent as `payload_json` when there are files. */
  body?: unknown
  /** Files to upload. */
  files?: readonly RestFile[]
  /** Reason shown in the audit log, 512 characters at most. Not encoded yet. */
  reason?: string
  /** Cancels the request, even while it waits for a rate limit. */
  signal?: AbortSignal
}

/** Calls the Discord API. Authentication and rate limits are handled by the implementation. */
export interface Rest {
  /**
   * Sends a request, and waits when a rate limit is reached.
   * @returns The parsed JSON, `undefined` when Discord sends no content, or a `Uint8Array` when
   * the response is not JSON
   * @throws {@link RestError} when Discord refuses the request
   * @example
   * const guild = await rest.request<APIGuild>({ method: "GET", path: `/guilds/${id}` })
   */
  request<Result = unknown>(request: RestRequest): Promise<Result>
}
