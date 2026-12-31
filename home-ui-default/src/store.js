import { reactive, watch } from 'vue'
import * as api from './api'

// Do not remove comments: they are the documentation, see ../README.md.

// sessionStorage keys of this tab's agent profile, e.g. 'writer', and open chat.
const PROFILE_KEY = 'home.profile'
const SESSION_KEY = 'home.session'

const SESSIONS_PER_PAGE = 30

const HOME_SYSTEM_MESSAGE =
  'This chat is on the Sandbox Home Page. ' +
  'If the user asks to open or see the browser, open the browser drawer ' +
  'unless they specify otherwise.'

// The whole page state. Chat entries are what the log renders, one of:
//   {kind: 'text', who: 'user'|'agent', text, ts, reaction, streaming}
//   {kind: 'tool', name, preview, status: 'running'|'done'|'failed', ts}
//   {kind: 'approval', runId, requestId, command, description, choices, answer}
//   {kind: 'error', text, ts}
export const state = reactive({
  // Agent profiles: [{id, display_name}], 'default' first. Never show id;
  // agentLook() in avatar.js gives the name and avatar to show.
  agents: [],
  // Profile the composer talks to; the session list shows its chats.
  profile: sessionStorage.getItem(PROFILE_KEY) || 'default',
  // Web chats of the selected profile, most recently active first.
  sessions: [],
  sessionLimit: SESSIONS_PER_PAGE,
  moreSessions: false,
  // Open chat; null is a new chat that is created on its first message.
  sessionId: null,
  // Side drawer shown on the right: 'browser', 'files' or null; 'fullscreen' is
  // the browser drawer with its stream filling the page.
  drawer: null,
  voice: false,
  drafting: false,
  // Session id -> chat entries, for every chat opened in this page.
  entries: {},
  cursors: {},
  // Session id -> {runId, steers} while the agent works on that chat.
  runs: {}
})

// Save the session id, so recoverSession() can recover it after a live reload.
watch(
  () => state.sessionId,
  (id) => { sessionStorage.setItem(SESSION_KEY, id ?? '') }
)

// The selected profile's {id, display_name}; undefined until agents load.
export const currentAgent = () =>
  state.agents.find((a) => a.id === state.profile) || state.agents[0]

const now = () => Date.now() / 1000

// Message content is a string or a list of parts:
// [{type: 'text', text: 'hi'}, {type: 'image_url', ...}] -> 'hi'.
function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.filter((p) => p.type === 'text').map((p) => p.text).join('\n')
}

// Hermes saves a follow-up sent while the agent works between two marker lines:
// '[OUT-OF-BAND USER MESSAGE ...]\nhi\n[/OUT-OF-BAND USER MESSAGE]' -> 'hi'.
const stripSteerMarker = (text) => text.split('\n').slice(1, -1).join('\n')

// Saved messages -> chat entries. Tool results (role 'tool') are left out;
// the tool card from the assistant's tool_calls stands for them.
function historyEntries(messages) {
  const entries = []
  for (const m of messages) {
    if (m.display_kind === 'hidden') continue
    let text = textOf(m.content)
    if (m.display_kind === 'steer') {
      text = stripSteerMarker(text)
    }
    if (m.role === 'user' && text) {
      entries.push({ kind: 'text', who: 'user', text, ts: m.timestamp })
    }
    if (m.role === 'assistant') {
      if (text) entries.push({ kind: 'text', who: 'agent', text, ts: m.timestamp })
      for (const call of m.tool_calls || []) {
        entries.push({
          kind: 'tool', name: call.function?.name, status: 'done', ts: m.timestamp
        })
      }
    }
  }
  return entries
}

export async function loadAgents() {
  state.agents = await api.listAgents()
  if (!state.agents.some((a) => a.id === state.profile)) state.profile = 'default'
}

let latestLoad = 0

export async function loadSessions(limit = state.sessionLimit) {
  const load = ++latestLoad
  const sessions = await api.listSessions(state.profile, limit)
  // Only if no newer load started during await, e.g. by switching agents.
  if (load === latestLoad) {
    state.sessionLimit = limit
    state.sessions = sessions
    state.moreSessions = sessions.length >= limit
  }
}

export async function loadMoreSessions() {
  await loadSessions(state.sessionLimit + SESSIONS_PER_PAGE)
}

export async function selectProfile(id) {
  state.voice = false
  state.profile = id
  state.sessionId = null
  state.sessions = []
  state.sessionLimit = SESSIONS_PER_PAGE
  state.moreSessions = false
  sessionStorage.setItem(PROFILE_KEY, id)
  await loadSessions()
  // Opens the profile's most recently active chat; a profile without chats
  // opens a new chat. Pinned chats may be listed out of recency order.
  const newest = state.sessions.reduce(
    (a, b) => (b.last_active > a.last_active ? b : a),
    state.sessions[0]
  )
  await openSession(newest?.id ?? null)
}

export async function openSession(id) {
  state.voice = false
  // A chat with a running turn keeps its live entries.
  if (id && !state.runs[id]) {
    const { data, pagination } = await api.listMessages(state.profile, id)
    state.entries[id] = historyEntries(data)
    state.cursors[id] = pagination.next_cursor
  }
  state.sessionId = id
}

export async function loadOlder() {
  const id = state.sessionId
  const list = state.entries[id]
  const { data, pagination } =
    await api.listMessages(state.profile, id, state.cursors[id])
  // In case the user switched chats and came back during the wait.
  if (state.entries[id] === list) {
    // Prepend the older messages.
    list.unshift(...historyEntries(data))
    state.cursors[id] = pagination.next_cursor
  }
}

export async function recoverSession() {
  const savedId = sessionStorage.getItem(SESSION_KEY)
  if (!savedId) return
  try {
    await openSession(savedId)
  } catch {
    // A failed recovery leaves the blank chat or the user's newer selection open.
  }
}

export async function togglePin(session) {
  await api.updateSession(state.profile, session.id, { pinned: !session.pinned })
  await loadSessions()
}

export async function removeSession(session) {
  await api.deleteSession(state.profile, session.id)
  delete state.entries[session.id]
  delete state.cursors[session.id]
  if (state.sessionId === session.id) await openSession(null)
  await loadSessions()
}

export async function stop() {
  const runId = state.runs[state.sessionId]?.runId
  if (runId) await api.stopRun(state.profile, runId)
}

export async function steer(text) {
  const id = state.sessionId
  const run = state.runs[id]
  if (!run?.runId) {
    throw new Error('No running task to steer.')
  }
  const request = api.steerRun(state.profile, run.runId, text)
  run.steers.push(request)
  await request
  state.entries[id].push({
    kind: 'text',
    who: 'user',
    text,
    ts: now()
  })
}

export async function answerApproval(entry, choice) {
  await api.answerApproval(state.profile, entry.runId, choice, entry.requestId)
  entry.answer = choice
}

// Sends one message and renders the reply live, Discord-style:
// 1. 'run.started' (the gateway got the message): 👀 on the user's message.
// 2. 'assistant.delta': the agent's message grows in place while it streams.
// 3. 'tool.*': a tool card per call, from running to done or failed.
// 4. 'run.completed': 👀 becomes ✅; a failure or stop becomes ❌.
export async function send(text, signal, extraInstructions) {
  const profile = state.profile
  let id = state.sessionId
  if (!id) {
    id = (await api.createSession(profile)).id
    if (signal?.aborted) return
    state.entries[id] = []
    state.sessionId = id
  }
  state.entries[id].push({
    kind: 'text',
    who: 'user',
    text,
    ts: now(),
    reaction: null
  })
  const systemMessage = [HOME_SYSTEM_MESSAGE, extraInstructions].filter(Boolean).join('\n\n')
  const answer = await runTurn(profile, id, text, systemMessage)
  // Reload the list of chats in the sidebar.
  // If this fails, don't show an error. The user already has the answer.
  if (state.profile === profile) {
    loadSessions().catch(console.error)
  }
  return answer
}

async function runTurn(profile, id, text, systemMessage) {
  const list = state.entries[id]
  const mine = list.findLast((e) => e.who === 'user')
  state.runs[id] = { runId: null, steers: [] }
  // The agent message currently receiving deltas; a tool call ends it.
  let reply = null
  let answer
  let completed = false
  let pendingSteer
  const endReply = () => {
    if (reply) reply.streaming = false
    reply = null
  }
  const say = (body) => {
    endReply()
    list.push({ kind: 'text', who: 'agent', text: body, ts: now() })
  }

  const handlers = {
    'run.started': (data) => {
      mine.reaction = '👀'
      state.runs[id].runId = data.run_id
    },
    'assistant.delta': (data) => {
      if (!reply) {
        list.push({ kind: 'text', who: 'agent', text: '', ts: now(), streaming: true })
        reply = list.at(-1)
      }
      reply.text += data.delta
    },
    // Text the agent wrote between tool calls that was not streamed as deltas.
    'assistant.commentary': (data) => {
      if (!data.already_streamed) say(data.text)
    },
    'tool.started': (data) => {
      endReply()
      // `home_page` tool (Hermes plugin `home_page`): the agent opens or closes
      // the browser drawer. Only the chat on screen can do this.
      if (id === state.sessionId && data.tool_name === 'home_page') {
        if (['browser', 'fullscreen'].includes(data.args.drawer)) {
          // home_page({drawer: 'browser'}): open the browser drawer.
          // home_page({drawer: 'fullscreen'}): make the browser fill the page.
          state.drawer = data.args.drawer
        } else if (data.args.drawer === 'none' && state.drawer !== 'files') {
          // home_page({drawer: 'none'}): close it, but not the Files drawer.
          state.drawer = null
        }
      }
      list.push({
        kind: 'tool', name: data.tool_name, preview: data.preview,
        status: 'running', ts: now()
      })
    },
    'tool.completed': (data) => finishTool(data.tool_name, 'done'),
    'tool.failed': (data) => finishTool(data.tool_name, 'failed'),
    'approval.request': (data) => {
      endReply()
      list.push({
        kind: 'approval', runId: data.run_id, requestId: data.request_id,
        command: data.command, description: data.description,
        choices: data.choices, answer: null
      })
    },
    // The final reply text; it replaces the streamed text of the same message.
    'assistant.completed': (data) => {
      pendingSteer = data.pending_steer
      answer = data.content || reply?.text
      if (reply) {
        // reply.text is every `data.delta` joined together. `answer` is normally
        // better, because Hermes has replaced picture paths with the pictures:
        //   'MEDIA:/home/agent/chart.png' -> '![image](data:image/png;base64,…)'
        // But after a follow-up question, `answer` is missing the first answer:
        //   reply.text: 'Sky is… Grass is…'
        //   answer:     'Grass is…'
        // A missing answer is worse than a missing picture, so keep reply.text.
        if (state.runs[id].steers.length == 0) {
          reply.text = answer
        }
        endReply()
      } else if (data.content) {
        say(data.content)
      }
    },
    'run.completed': () => {
      mine.reaction = '✅'
      completed = true
    },
    'run.failed': () => { mine.reaction = '❌' },
    'run.cancelled': () => { mine.reaction = '❌' },
    error: (data) => {
      mine.reaction = '❌'
      list.push({ kind: 'error', text: data.message, ts: now() })
    }
  }
  // The newest running card of this tool: 'terminal' -> its card.
  const finishTool = (name, status) => {
    const card = list.findLast(
      (e) => e.kind === 'tool' && e.name === name && e.status === 'running'
    )
    if (card) card.status = status
  }

  try {
    await api.streamChat(
      profile, id, text,
      (event, data) => handlers[event]?.(data),
      systemMessage
    )
  } catch (err) {
    mine.reaction = '❌'
    list.push({ kind: 'error', text: err.message, ts: now() })
  } finally {
    endReply()
    await Promise.allSettled(state.runs[id].steers)
    delete state.runs[id]
  }
  // Hermes finished without reading this follow-up. Send it as a new task.
  if (pendingSteer) {
    return runTurn(profile, id, pendingSteer, systemMessage)
  }
  if (completed) {
    return answer
  }
}
