// Disabled legacy macOS notification, retained for reference.
// import { execFile } from 'node:child_process'
// import { homedir } from 'node:os'
// import { join } from 'node:path'
// import { promisify } from 'node:util'

// const runFile = promisify(execFile)

// macOS Sky owns the visible session separately from the REPL transport.
// Match Codex's notify wire format without forwarding conversation content.
// export async function notifyMacTurnEnd(sessionId, turnId) {
//   if (!sessionId || !turnId) throw new Error('Missing Sky turn identity')
//   const client = join(process.env.CODEX_HOME || join(homedir(), '.codex'),
//     'computer-use', 'Codex Computer Use.app', 'Contents', 'SharedSupport',
//     'SkyComputerUseClient.app', 'Contents', 'MacOS', 'SkyComputerUseClient')
//   const payload = {
//     type: 'agent-turn-complete',
//     'thread-id': sessionId,
//     'turn-id': turnId,
//     cwd: process.cwd(),
//     'input-messages': [],
//     'last-assistant-message': null,
//   }
//   await runFile(client, ['turn-ended', JSON.stringify(payload)], { timeout: 5000 })
// }
