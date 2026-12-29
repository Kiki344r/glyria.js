import { Permissions, toPermissionBitfield } from "@glyria/core"
import { describe, expect, it } from "vitest"

describe("Permissions", () => {
  it("reads a bitfield of any size", () => {
    const permissions = new Permissions(String((1n << 11n) | (1n << 49n)))
    expect(permissions.has("SendMessages")).toBe(true)
    expect(permissions.has("BanMembers")).toBe(false)
    expect(permissions.missing("SendMessages", "BanMembers")).toEqual(["BanMembers"])
    expect([...permissions]).toEqual(["SendMessages", "SendPolls"])
  })

  it("allows everything to an administrator", () => {
    expect(new Permissions(String(1n << 3n)).has("BanMembers")).toBe(true)
  })

  it("converts names, and refuses the unknown ones", () => {
    expect(toPermissionBitfield(["KickMembers", "BanMembers"])).toBe("6")
    expect(() => toPermissionBitfield(["Ban" as "BanMembers"])).toThrow("Ban")
  })
})
