// A bot process, for the tests of GlyriaProcess: `bot.ts <directory> [leave]`.
import { GlyriaProcess } from "../../src/index.js"

const [directory, mode] = process.argv.slice(2)
const client = await new GlyriaProcess({ directory: directory! }).open()
process.stdout.write("connected\n")
if (mode === "leave") client.close()
