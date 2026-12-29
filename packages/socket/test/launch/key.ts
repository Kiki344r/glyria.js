// Prints the key of a folder, for the tests of sharedKey: `key.ts <folder>`.
import { sharedKey } from "../../src/launch/socketPath.js"

process.stdout.write(sharedKey(process.argv[2]).key.toString("hex"))
