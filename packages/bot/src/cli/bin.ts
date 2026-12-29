#!/usr/bin/env node
import { main } from "./main.js"
import { ignoreClosedOutput } from "./output.js"

ignoreClosedOutput()
const code = await main(process.argv.slice(2))
// The code of the bot can leave connections open, which would keep a finished command running.
if (code !== undefined) process.exit(code)
