/**
 * ChatGPT computer-use MCP connection with elicitation-based app authorization.
 *
 * The ChatGPT cua-repl server asks for consent with the MCP 2025 form
 * elicitation request. This connection advertises that capability and forwards
 * each request to DeepSeek Harness's user-question UI as an approval card.
 */
// import { notifyMacTurnEnd } from './turn-end.js'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const name = 'computer-use-connection'
export const inject = ['tools', 'systemPrompt']

/** Question id shared with the client-side approval card. */
export const APPROVAL_QUESTION_ID = 'computer-use-mcp-approval'

const ALLOW_SESSION = 'Allow for this session'
const DENY_SESSION = 'Deny'
const ALLOW_ALWAYS = 'Always allow'
const DENY_ALWAYS = 'Always deny'

/** Exact server message used only by ChatGPT's audio-recording approval request. */
const AUDIO_APPROVAL_MESSAGE = 'Allow Computer Use to record computer audio?'

/** Maximum DeepSeek tool-name length and its allowed alphabet. */
const MAX_PUBLIC_NAME_LENGTH = 64
const INVALID_NAME_CHARS = /[^A-Za-z0-9_-]/g
const HASH_LENGTH = 12

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function publicToolName(serverName, rawName) {
  const joined = `mcp__${serverName}__${rawName}`
  const normalized = joined.replace(INVALID_NAME_CHARS, '_')
  if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH) return normalized
  const hash = createHash('sha256').update(`${serverName}\0${rawName}`).digest('hex').slice(0, HASH_LENGTH)
  return `${normalized.slice(0, MAX_PUBLIC_NAME_LENGTH - HASH_LENGTH - 1)}_${hash}`
}

/** Extract the human app name that the server put into the approval metadata. */
function appLabelOf(meta, message) {
  const displayed = Array.isArray(meta.tool_params_display) ? meta.tool_params_display : []
  const app = displayed.find(entry => isRecord(entry) && (entry.name === 'app' || entry.display_name === 'App'))
  const fromMeta = nonEmptyString(app?.value)
  if (fromMeta !== undefined) return fromMeta
  const quoted = /["“]([^"”]+)["”]/u.exec(message)
  return nonEmptyString(quoted?.[1])
}

/** Build the approval request consumed by the Host question service and the Client approval card. */
export function buildApprovalQuestion(params) {
  const meta = isRecord(params?._meta) ? params._meta : {}
  const rawMessage = typeof params?.message === 'string' ? params.message : ''
  const message = nonEmptyString(rawMessage) ?? ''
  const toolName = nonEmptyString(meta.tool_name) ?? ''
  // Only the server's explicit audio tool requests audio. Apps such as Audacity
  // or Audio Hijack stay ordinary app approvals, with their subject preserved.
  const audio = meta.tool_name === 'start_audio_recording'
    || (toolName === '' && rawMessage === AUDIO_APPROVAL_MESSAGE)
  const appLabel = audio ? undefined : appLabelOf(meta, message)
  const persist = meta.persist
  const persistent = persist === 'always' || (Array.isArray(persist) && persist.includes('always'))

  const enQuestion = message || (audio
    ? AUDIO_APPROVAL_MESSAGE
    : appLabel !== undefined
      ? `Allow Computer Use to use "${appLabel}"?`
      : 'Allow Computer Use to continue?')
  const zhQuestion = audio
    ? '允许 Computer Use 录制电脑音频吗？'
    : appLabel !== undefined
      ? `允许 Computer Use 使用“${appLabel}”吗？`
      : '允许 Computer Use 继续吗？'

  const enWhat = audio
    ? ' Computer Use can record computer audio after you allow it.'
    : appLabel !== undefined
      ? ` Computer Use can launch if needed, read, capture, and control "${appLabel}" after you allow it.`
      : ' Computer Use can read screen content and operate apps after you allow it.'
  const zhWhat = audio
    ? '允许后，Computer Use 可录制电脑音频。'
    : appLabel !== undefined
      ? `允许后，Computer Use 可在需要时启动“${appLabel}”、读取其屏幕内容并操作该应用。`
      : '允许后，Computer Use 可读取屏幕内容并操作应用。'

  const enSource = "This request comes from ChatGPT's computer-use service, not DeepSeek Harness's built-in Computer use."
  const zhSource = '此请求来自 ChatGPT 的 computer-use（电脑操控）服务，并非 DeepSeek Harness 内置的电脑操控。'
  const enScope = persistent
    ? ' When unchecked, Allow applies only to this conversation and Reject declines only this request; checking "Remember my choice for this app" remembers either Allow or Reject for this app in future conversations.'
    : ' Allow applies only to this session and Reject declines only this request.'
  const zhScope = persistent
    ? '不勾选“记住对此应用的选择”时，允许仅对当前对话生效，拒绝仅拒绝本次请求；勾选后，允许或拒绝都会在未来的对话中对此应用生效。'
    : '允许仅对当前会话生效，拒绝仅拒绝本次请求。'
  const detailEn = enSource + enWhat + enScope
  const detailZh = zhSource + zhWhat + zhScope

  const options = [{ label: ALLOW_SESSION }, { label: DENY_SESSION }]
  if (persistent) options.push({ label: ALLOW_ALWAYS }, { label: DENY_ALWAYS })

  const display = {
    question: { en: enQuestion, zh: zhQuestion },
    detail: { en: detailEn, zh: detailZh },
    ...(persistent ? {} : { approve: { en: ALLOW_SESSION, zh: '本会话允许' } }),
  }
  const intent = {
    kind: 'approval',
    approve: ALLOW_SESSION,
    reject: DENY_SESSION,
    ...(persistent ? { remember: { approve: ALLOW_ALWAYS, reject: DENY_ALWAYS } } : {}),
    ...(appLabel === undefined ? {} : { subject: { name: appLabel } }),
    display,
  }
  const question = {
    id: APPROVAL_QUESTION_ID,
    question: enQuestion,
    detail: detailEn,
    options,
    intent,
  }
  return { question, persistent, audio, appLabel }
}

/** Map one selected approval option to the MCP ElicitResult returned to the server. */
export function elicitResultForChoice(choice, persistent) {
  switch (choice) {
    case ALLOW_SESSION:
      return { action: 'accept', content: { persist: 'session' } }
    case DENY_SESSION:
      // One-shot refusal: send no persistence hint so the server records nothing.
      return { action: 'decline' }
    case ALLOW_ALWAYS:
      if (persistent) return { action: 'accept', content: { persist: 'always' } }
      break
    case DENY_ALWAYS:
      if (persistent) return { action: 'decline', content: { persist: 'always' } }
      break
    default:
      break
  }
  return { action: 'cancel' }
}

/** Translate the structured user-question answer back into an MCP ElicitResult. */
export function interpretApprovalAnswer(answer, persistent) {
  const item = Array.isArray(answer?.answers)
    ? answer.answers.find(entry => entry?.id === APPROVAL_QUESTION_ID)
    : undefined
  if (item === undefined) return { action: 'cancel' }
  if (item.custom !== undefined
    && (typeof item.custom !== 'string' || item.custom.trim() !== '')) return { action: 'cancel' }
  const selected = Array.isArray(item.selected) ? item.selected : []
  if (selected.length !== 1) return { action: 'cancel' }
  return elicitResultForChoice(selected[0], persistent)
}

/** Child env used by the MCP server: ambient secrets and DSH_* variables are not forwarded. */
function childEnvironment(extra) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue
    if (key.startsWith('DSH_') || /KEY|PASSWORD|SECRET|TOKEN/i.test(key)) continue
    // Runtime-owned variables come from config.env/resolveWindowsLaunch, never from the ambient shell.
    if (/^(?:SKY_CUA_NATIVE_PIPE|CUA_REPL_|NODE_REPL_)/i.test(key)) continue
    env[key] = value
  }
  return { ...env, ...extra }
}

/** Candidate cua_node directories bundled with the Windows ChatGPT/Codex app, newest first. */
function windowsCuaNodeCandidates(explicit) {
  const home = process.env.USERPROFILE || homedir()
  const candidates = []
  const push = (dir) => { if (typeof dir === 'string' && dir.trim() !== '') candidates.push(dir.trim()) }
  push(explicit)
  push(process.env.DSH_CODEX_CUA_NODE)
  const codexHome = process.env.CODEX_HOME || join(home, '.codex')
  // 1. Paths the Codex app recorded in its cached unified-computer-use plugin.
  try {
    const root = join(codexHome, 'plugins', 'cache', 'openai-bundled', 'unified-computer-use')
    for (const version of readdirSync(root).sort().reverse()) {
      try {
        const mcp = JSON.parse(readFileSync(join(root, version, '.mcp.json'), 'utf8'))
        const env = mcp?.mcpServers?.cua_repl?.env ?? {}
        for (const key of ['NODE_REPL_NODE_MODULE_DIRS', 'NODE_REPL_NODE_PATH']) {
          const value = typeof env[key] === 'string' ? env[key] : ''
          if (value === '') continue
          // <cua_node>\bin\node_modules or <cua_node>\bin\node.exe -> <cua_node>
          push(dirname(dirname(value)))
        }
      } catch {}
    }
  } catch {}
  // 2. Installed MSIX package location.
  try {
    const output = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      '(Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation',
    ], { encoding: 'utf8', timeout: 15_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    const location = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean).pop()
    if (location !== undefined) push(join(location, 'app', 'resources', 'cua_node'))
  } catch {}
  // 3. Runtime versions downloaded under %LOCALAPPDATA%\OpenAI\Codex\runtimes.
  try {
    const runtimes = join(process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'OpenAI', 'Codex', 'runtimes', 'cua_node')
    const versions = readdirSync(runtimes)
      .map(name => ({ name, mtime: statSync(join(runtimes, name)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)
    for (const { name } of versions) push(join(runtimes, name))
  } catch {}
  return [...new Set(candidates.map(dir => resolve(dir)))]
}

function isWindowsCuaNode(dir) {
  return existsSync(join(dir, 'bin', 'node.exe'))
    && existsSync(join(dir, 'bin', 'node_repl.exe'))
    && existsSync(join(dir, 'bin', 'node_modules', '@oai', 'cua-repl', 'bin', 'cua-repl.mjs'))
}

/** Build the standalone (non-Electron-pipe) launch for the Codex Windows computer-use MCP server. */
async function resolveWindowsLaunch(config) {
  const explicit = typeof config.windowsRuntime === 'string' && config.windowsRuntime !== 'auto'
    ? config.windowsRuntime
    : undefined
  const dir = windowsCuaNodeCandidates(explicit).find(isWindowsCuaNode)
  if (dir === undefined) {
    throw new Error(
      'computer-use: cannot find the Codex Windows computer-use runtime (cua_node). '
      + 'Install or update the ChatGPT/Codex desktop app, or set config.windowsRuntime / DSH_CODEX_CUA_NODE to its cua_node directory.',
    )
  }
  const bin = join(dir, 'bin')
  const cuaReplDir = join(bin, 'node_modules', '@oai', 'cua-repl')
  const env = {
    CUA_REPL_ENABLED_SURFACES: 'computer',
    NODE_REPL_NODE_MODULE_DIRS: join(bin, 'node_modules'),
    NODE_REPL_TRUSTED_CODE_PATHS: join(bin, 'node_modules'),
    NODE_REPL_NODE_PATH: join(bin, 'node.exe'),
  }
  // Start node_repl with --disable-sandbox: with CODEX_CLI_PATH set for the Sky helper, node_repl
  // would otherwise run the JS kernel inside the Codex Windows sandbox, which blocks the helper's
  // own `codex app-server` child process.
  const codexExe = resolve(dir, '..', 'codex.exe')
  if (existsSync(codexExe)) env.CODEX_CLI_PATH = codexExe
  const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex')
  if (existsSync(codexHome)) env.CODEX_HOME = codexHome
  // Reuse cua-repl's own launch-environment builder for the tool instructions and trusted services.
  try {
    const environmentModule = join(cuaReplDir, 'dist', 'lib', 'js', 'oai_js_cua_repl', 'src', 'environment.js')
    const { create_launch_environment: createLaunchEnvironment } = await import(pathToFileURL(environmentModule).href)
    const instructionsDirectory = pathToFileURL(join(cuaReplDir, 'instructions') + sep).href
    const built = createLaunchEnvironment({
      env: { ...process.env, ...env },
      instructions_directory: instructionsDirectory,
      platform: process.platform,
    })
    for (const key of [
      'CUA_REPL_ENABLED_SURFACES',
      'NODE_REPL_UNTRUSTED_ENV_ALLOWLIST',
      'NODE_REPL_TRUSTED_SERVICES',
      'NODE_REPL_JS_BANNER',
      'NODE_REPL_TOOL_OVERRIDES',
    ]) {
      if (typeof built[key] === 'string') env[key] = built[key]
    }
  } catch {
    env.NODE_REPL_JS_BANNER = 'await import("@oai/cua/tinyskyAlt");'
    env.NODE_REPL_TRUSTED_SERVICES = JSON.stringify({ sky: '@oai/sky/service' })
    env.NODE_REPL_UNTRUSTED_ENV_ALLOWLIST = 'CUA_REPL_ENABLED_SURFACES,CUA_REPL_BROWSER_ENV,CUA_REPL_CONFIRMATION_POLICY_CONFIG'
  }
  return {
    command: join(bin, 'node_repl.exe'),
    args: ['--disable-sandbox'],
    // Resolved Windows runtime variables win over the macOS defaults shipped in cordis.patch.yml.
    env: { ...(isRecord(config.env) ? config.env : {}), ...env },
    cwd: nonEmptyString(config.cwd),
    runtimeDir: dir,
  }
}

/** Resolve the MCP server launch command for the current platform. */
async function resolveLaunch(config) {
  if (process.platform === 'win32' && config?.windowsRuntime !== false) {
    return await resolveWindowsLaunch(config)
  }
  return {
    command: config?.command,
    args: Array.isArray(config?.args) ? config.args.map(String) : [],
    env: isRecord(config?.env) ? config.env : {},
    cwd: nonEmptyString(config?.cwd),
  }
}

/** Metadata letting ChatGPT's runtime correlate a call with its session and tool call. */
function toolMetadata(execution, turnId) {
  const sessionId = execution.agent?.session?.id
  const callId = typeof execution.callId === 'string' && execution.callId !== '' ? execution.callId : undefined
  if (sessionId === undefined && callId === undefined) return undefined
  const turn = {}
  if (sessionId !== undefined) {
    Object.assign(turn, {
      conversation_id: sessionId,
      conversationId: sessionId,
      thread_id: sessionId,
      threadId: sessionId,
      session_id: sessionId,
      sessionId,
      turn_id: turnId,
      turnId,
    })
  }
  if (callId !== undefined) Object.assign(turn, { call_id: callId, callId, item_id: callId })
  return {
    ...(callId === undefined ? {} : { callId }),
    'x-codex-turn-metadata': turn,
  }
}

/** Locate the running DSH CLI package for its bundled MCP SDK and tool helper. */
function resolveDshInstallDir() {
  const candidates = []
  if (typeof process.env.DSH_INSTALL_DIR === 'string' && process.env.DSH_INSTALL_DIR !== '') {
    candidates.push(process.env.DSH_INSTALL_DIR)
  }
  if (typeof process.resourcesPath === 'string' && process.resourcesPath !== '') {
    candidates.push(join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
    candidates.push(join(process.resourcesPath, 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  }
  const executableDir = dirname(process.execPath)
  candidates.push(join(executableDir, '..', 'Resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  candidates.push(join(executableDir, '..', 'Resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'package.json'))) return candidate
  }
  throw new Error(
    'computer-use: cannot locate the running DeepSeek Harness installation; '
    + `DSH_INSTALL_DIR=${JSON.stringify(process.env.DSH_INSTALL_DIR)}, execPath=${JSON.stringify(process.execPath)}`,
  )
}

let runtimePromise
async function loadRuntime() {
  runtimePromise ??= (async () => {
    const installDir = resolveDshInstallDir()
    const requireFromDsh = createRequire(join(installDir, 'package.json'))
    const [mcpClient, sdk, sdkStdio] = await Promise.all([
      import(pathToFileURL(requireFromDsh.resolve('@deepseek-ai/dsh-mcp-client')).href),
      import(pathToFileURL(requireFromDsh.resolve('@modelcontextprotocol/client')).href),
      import(pathToFileURL(requireFromDsh.resolve('@modelcontextprotocol/client/stdio')).href),
    ])
    return {
      createMcpToolDefinition: mcpClient.createMcpToolDefinition,
      Client: sdk.Client,
      StdioClientTransport: sdkStdio.StdioClientTransport,
    }
  })().catch((error) => {
    runtimePromise = undefined
    throw error
  })
  return await runtimePromise
}

export function apply(ctx, config) {
  const tasks = new Map()
  ctx.effect(() => () => Promise.all([...tasks.values()].map(task => task.stop())), 'computer-use tasks')
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/end') void tasks.get(session)?.stop()
  })
  ctx.on('agent/status', ({ agent, status }) => {
    if (status === 'idle') void tasks.get(agent.session)?.stop()
  })
  ctx.on('agent/disposed', ({ agent }) => tasks.get(agent.session)?.stop())

  ctx.provide('chatgptComputerUse', {
    async submit({ agent, signal }, message) {
      const session = agent.session
      function checkIdle() {
        if (agent.status !== 'idle' || agent.inbox?.nextTurn?.length || agent.inbox?.nextStep?.length) {
          throw new Error('当前会话忙，请等本轮结束后再使用 /computer-use。')
        }
      }
      checkIdle()
      if (tasks.has(session)) throw new Error('电脑操控正在启动。')
      const controller = new AbortController()
      const task = {
        stop() {
          if (tasks.get(session) === task) tasks.delete(session)
          controller.abort()
          return task.closed
        },
      }
      tasks.set(session, task)
      const cancel = () => task.stop()
      signal.addEventListener('abort', cancel, { once: true })
      try {
        signal.throwIfAborted()
        const runtime = await loadRuntime()
        controller.signal.throwIfAborted()
        await connect(ctx, config, runtime, agent, message.id, task, controller.signal)
        controller.signal.throwIfAborted()
        checkIdle()
        // The command request ends after submission. The turn now owns the tools.
        signal.removeEventListener('abort', cancel)
        agent.followup(message)
      } catch (error) {
        await task.stop()
        throw error
      } finally {
        signal.removeEventListener('abort', cancel)
      }
    },
  })
}

async function connect(ctx, config, runtime, agent, turnId, task, lifetime) {
  const serverName = nonEmptyString(config?.serverName) ?? 'computer-use'
  if (!/^[A-Za-z0-9_-]{1,32}$/u.test(serverName)) {
    throw new Error(`computer-use: invalid serverName ${JSON.stringify(serverName)}`)
  }
  const launch = await resolveLaunch(config)
  const { command, args, env, cwd } = launch
  if (typeof command !== 'string' || command === '') {
    throw new Error('computer-use: config.command must name the ChatGPT runtime node executable')
  }
  if (launch.runtimeDir !== undefined) ctx.logger.info?.(`computer-use: using Codex runtime at ${launch.runtimeDir}`)
  const toolCallTimeoutMs = Number.isFinite(config.toolCallTimeoutMs) && config.toolCallTimeoutMs > 0
    ? config.toolCallTimeoutMs
    : 300_000
  const startupTimeoutMs = Number.isFinite(config.startupTimeoutMs) && config.startupTimeoutMs > 0
    ? config.startupTimeoutMs
    : 60_000
  const client = new runtime.Client(
    { name: 'dsh-computer-use', version: '1.1.0' },
    { capabilities: { elicitation: {} } },
  )
  let activeCall
  let queueTail = Promise.resolve()
  const sessionId = agent.session.id
  let notifyEnd = false
  const toolDisposers = []
  const approvalQuestionId = APPROVAL_QUESTION_ID

  async function dispose() {
    for (const release of toolDisposers.splice(0).reverse()) {
      try { release() } catch (error) { ctx.logger.warn('computer-use: unregister failed', error) }
    }
    // 经确认 服务端会检测调用者进程身份，故无法在会话结束后自动取消computer-use 会话。
    // await notifyMacTurnEnd(sessionId, turnId)
    // The MCP lifecycle notification only releases runtime resources.
    if (notifyEnd) {
      try {
        const result = await client.callTool({
          name: 'turn_ended',
          arguments: { hook_event_name: 'Stop', session_id: sessionId, turn_id: turnId },
        }, { timeout: 1500 })
        if (result.isError) ctx.logger.warn('computer-use: turn_ended declined')
      } catch (error) {
        ctx.logger.warn('computer-use: turn_ended failed', error)
      }
    }
    try { await client.close() } catch (error) {
      ctx.logger.warn('computer-use: MCP client close failed', error)
    }
  }

  lifetime.addEventListener('abort', () => { task.closed = dispose() }, { once: true })

  /** The single in-flight tool call owns any elicitation request it triggers. */
  async function runSerialized(execution, task) {
    if (execution.agent !== agent) throw new Error('Computer use is limited to the invoking agent')
    const previous = queueTail
    let release
    queueTail = new Promise(resolve => { release = resolve })
    await previous
    const signal = AbortSignal.any([
      execution.signal ?? new AbortController().signal,
      lifetime,
    ])
    try {
      signal.throwIfAborted()
      activeCall = { execution, signal }
      return await task(signal)
    } finally {
      if (activeCall?.execution === execution) activeCall = undefined
      release()
    }
  }

  async function handleElicitation(request) {
    const params = request?.params
    if (!isRecord(params) || (params.mode !== undefined && params.mode !== 'form')) {
      return { action: 'cancel' }
    }
    const requestedSchema = params.requestedSchema
    const properties = isRecord(requestedSchema?.properties) ? requestedSchema.properties : undefined
    if (properties !== undefined && Object.keys(properties).length > 0) {
      ctx.logger.warn('computer-use: MCP form elicitation with fields is not supported; request declined')
      return { action: 'cancel' }
    }
    const call = activeCall
    const agent = call?.execution.agent
    if (call === undefined || agent === undefined) {
      ctx.logger.warn('computer-use: MCP approval request arrived without an active Agent tool call')
      return { action: 'cancel' }
    }
    const questions = ctx.get('userQuestions')
    if (questions === undefined) {
      ctx.logger.warn('computer-use: userQuestions service is unavailable for MCP approval')
      return { action: 'cancel' }
    }
    const { question, persistent } = buildApprovalQuestion(params)
    try {
      const answer = await questions.ask({
        agent,
        signal: call.signal,
        questions: [{ ...question, id: approvalQuestionId }],
      })
      return interpretApprovalAnswer(answer, persistent)
    } catch (error) {
      if (call.signal.aborted || error?.name === 'AbortError' || error?.code === 'ASK_CANCELLED') {
        return { action: 'cancel' }
      }
      ctx.logger.warn(`computer-use: MCP approval request was not answered: ${String(error)}`)
      return { action: 'cancel' }
    }
  }

  client.setRequestHandler('elicitation/create', handleElicitation)
  client.onclose = () => {
    if (!lifetime.aborted) {
      notifyEnd = false
      ctx.logger.warn('computer-use: MCP disconnected')
      void task.stop()
    }
  }

  const transport = new runtime.StdioClientTransport({
    command,
    args,
    env: childEnvironment(env),
    ...(cwd === undefined ? {} : { cwd }),
  })

  const startup = AbortSignal.any([lifetime, AbortSignal.timeout(startupTimeoutMs)])
  const cancelStartup = () => task.stop()
  startup.addEventListener('abort', cancelStartup, { once: true })
  try {
    await client.connect(transport, { signal: startup })
    const listed = await client.listTools({}, { signal: startup })
    startup.throwIfAborted()
    notifyEnd = listed.tools.some(tool => tool.name === 'turn_ended')
    if (!listed.tools.some(tool => tool.name === 'js')) throw new Error('MCP server lacks js')
    const skill = readFileSync(new URL('./skills/computer-use/SKILL.md', import.meta.url), 'utf8')
      .replace(/^---[\s\S]*?\n---\s*/, '')
    const instructions = [client.getInstructions(), skill].filter(Boolean).join('\n\n')
    // Register before followup: DSH snapshots declarations before agent/pre-step.
    const fiber = agent.ctx.inject(['tools', 'systemPrompt'], scoped => {
      lifetime.throwIfAborted()
      toolDisposers.push(scoped.systemPrompt.section({
        name: 'mcp:' + serverName,
        order: scoped.systemPrompt.getSectionOrder('MCP_SERVERS'),
        interpolate: false,
        text: context => context.scope === agent ? instructions : '',
        retirement: 'Computer use has ended. Its tools and instructions no longer apply.',
      }))
      for (const tool of listed.tools) {
        if (!['js', 'js_reset'].includes(tool.name)) continue
        const rawName = tool.name
        const publicName = publicToolName(serverName, rawName)
        const definition = runtime.createMcpToolDefinition(ctx, {
          name: publicName,
          rawName,
          description: tool.description ?? '',
          inputSchema: tool.inputSchema,
          outputSchema: tool.outputSchema,
          taskRequired: tool.execution?.taskSupport === 'required',
          call: async (toolArgs, execution) => await runSerialized(execution, async signal => {
            const metadata = toolMetadata(execution, turnId)
            return await client.callTool(
              {
                name: rawName,
                arguments: toolArgs,
                ...(metadata === undefined ? {} : { _meta: metadata }),
              },
              { signal, timeout: toolCallTimeoutMs },
            )
          }),
        })
        toolDisposers.push(scoped.tools.register(definition))
      }
    })
    toolDisposers.unshift(() => fiber.dispose().catch(error => ctx.logger.warn('computer-use: scope cleanup failed', error)))
    await fiber
  } finally {
    startup.removeEventListener('abort', cancelStartup)
  }
}
