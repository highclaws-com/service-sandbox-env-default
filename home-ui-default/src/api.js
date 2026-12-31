import axios from 'axios'

// Do not remove comments: they are the documentation, see ../README.md.

// Sandbox service APIs. Keep their URLs, fields and event names unchanged.
// Nothing here needs Vue, so a page built with any framework can reuse it.

// Hermes API key configured for this sandbox; keep it unchanged.
// Central gateway verifies the visitor's JWT uid matches the sandbox owner.
const KEY = 'hermes-api-server-key'

// Hermes API prefix per agent profile:
// 'default' -> /openai-endpoint/..., 'writer' -> /openai-endpoint/p/writer/...
const hermes = (profile, path) =>
  profile === 'default'
    ? `/openai-endpoint${path}`
    : `/openai-endpoint/p/${profile}${path}`

async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${KEY}`, ...options.headers }
  })
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return res
}

const json = (url, options) => request(url, options).then((res) => res.json())

const withJson = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
})

// Agent profiles -> [{id, display_name}]; 'default' is always first.
export const listAgents = () =>
  json('/mgr/api/v1/agents').then((res) => res.agents)

export async function voiceSession(sdp, signal) {
  const res = await fetch('/mgr/api/v1/voice/session', { ...withJson('POST', { sdp }), signal })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail)
  return data
}

// Web chats of one agent -> [{id, title, preview, pinned, last_active}].
// source=api_server excludes chats from messaging apps.
export const listSessions = (profile, limit) =>
  json(hermes(profile, `/api/sessions?source=api_server&limit=${limit}`))
    .then((res) => res.data)

export const createSession = (profile) =>
  json(hermes(profile, '/api/sessions'), withJson('POST', {}))
    .then((res) => res.session)

// Accepts {pinned}, {title} or {archived}.
export const updateSession = (profile, id, fields) =>
  json(hermes(profile, `/api/sessions/${id}`), withJson('PATCH', fields))

export const deleteSession = (profile, id) =>
  request(hermes(profile, `/api/sessions/${id}`), { method: 'DELETE' })

// Saved history -> {data: [{id, role, content, tool_calls, tool_call_id, timestamp}],
// pagination: {next_cursor}}.
export const listMessages = (profile, id, cursor) => {
  const query = new URLSearchParams({
    limit: 50, order: 'latest', include_compacted: true
  })
  if (cursor) query.set('before_cursor', cursor)
  return json(hermes(profile, `/api/sessions/${id}/messages?${query}`))
}

// Sends one message and calls onEvent(name, payload) for every SSE event until
// the turn ends. Closing this request interrupts the agent's turn.
// send() in store.js shows what each event means and carries.
export async function streamChat(profile, id, message, onEvent, systemMessage) {
  const res = await request(
    hermes(profile, `/api/sessions/${id}/chat/stream`),
    withJson('POST', { message, system_message: systemMessage })
  )
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += value
    const frames = buffer.split('\n\n')
    buffer = frames.pop()
    for (const frame of frames) {
      const event = frame.match(/^event: (.*)$/m)?.[1]
      const data = frame.match(/^data: (.*)$/m)?.[1]
      if (event && data) onEvent(event, JSON.parse(data))
    }
  }
}

export const stopRun = (profile, runId) =>
  json(hermes(profile, `/v1/runs/${runId}/stop`), { method: 'POST' })

export const steerRun = (profile, runId, input) =>
  json(
    hermes(profile, `/v1/runs/${runId}/steer`),
    withJson('POST', { input })
  )

// choice: one of the approval.request event's choices, e.g. 'once' or 'deny'.
export const answerApproval = (profile, runId, choice, requestId) =>
  json(
    hermes(profile, `/v1/runs/${runId}/approval`),
    withJson('POST', { choice, request_id: requestId })
  )

// Shared browser API (uses Chrome DevTools Protocol underneath).
// Endpoints this page does not call, also under /web-browser/api:
//   GET  /config         -> {streamUrl}
//     The video player's URL; resolve relative URLs against /web-browser/.
//   GET  /stream-status  -> {streaming, error?}
//     Whether the video service responds; it does not test playback.
//   POST /back[/<id>], /forward[/<id>], /reload[/<id>]  -> {status}
//     Move through the tab's history, or refresh its current page.
// <id> comes from listTabs or newTab. Without it, DevTools picks the tab, so
// pass the id of the tab whose visible is true to act on the one on screen.
// Errors: HTTP 500 {error}; unsupported key: HTTP 400 {error}.

// Tabs -> [{id, title, url, faviconUrl, type, visible}]; visible is the tab
// shown in the stream.
export const listTabs = () => json('/web-browser/api/tabs')

// e.g. 'cache:https://github.com/favicon.ico'
//   -> '/web-browser/api/favicon?url=https%3A%2F%2Fgithub.com%2Ffavicon.ico',
// which returns the cached icon as an image, or 404.
export const resolveCachedFavicon = (faviconUrl) => faviconUrl.startsWith('cache:')
  ? `/web-browser/api/favicon?url=${encodeURIComponent(faviconUrl.slice(6))}`
  : faviconUrl

export const switchTab = (id) =>
  json(`/web-browser/api/switch-tab/${id}`, { method: 'POST' })

export const closeTab = (id) =>
  json(`/web-browser/api/close-tab/${id}`, { method: 'POST' })

// Opens url in a new tab; switchTab brings it into view.
// colorScheme: 'light' | 'dark'; language: optional, defaults to 'en-US'.
// -> {status, id}
export const newTab = (url, colorScheme, language) =>
  json('/web-browser/api/new-tab', withJson('POST', { url, colorScheme, language }))

// Inserts text into the tab's focused input -> {status}
export const typeText = (id, text) =>
  json(`/web-browser/api/type/${id}`, withJson('POST', { text }))

// Presses and releases a key, e.g. 'Enter' submits a focused form -> {status}
// Keys: Enter, Tab, Backspace, Escape, ArrowLeft/Up/Right/Down.
export const pressKey = (id, key) =>
  json(`/web-browser/api/key/${id}`, withJson('POST', { key }))

// File API paths omit the /worktrees prefix: '/' lists /worktrees. The agent
// sees '/notes/a.md' as /worktrees/notes/a.md. Failures use non-2xx HTTP status
// codes with {error}.
async function fileRequest(url, options) {
  const res = await fetch(url, options)
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return res.json()
}

// First page of a folder -> [{name, path, isDir, size, mtime, ext}].
// Add &page=2 for the next page; the response's pagination has
// {page, limit, totalItems, totalPages}.
// sortBy: name/size/ext/mtime; sortOrder: asc/desc.
export const listFiles = (dir) =>
  fileRequest(
    `/file-api/api/files?dir=${encodeURIComponent(dir)}&sortBy=name&sortOrder=asc`
  ).then((res) => res.items)

// '/notes/a b.png' -> '/file-api/api/file/content?path=%2Fnotes%2Fa%20b.png'
// GET returns the file bytes, for text, images or media; it supports Range
// headers for partial downloads and media seeking.
// PUT creates or replaces the file -> {message}. Send raw text/bytes with the
// file's Content-Type, not a JSON wrapper.
export const fileContentUrl = (path) =>
  `/file-api/api/file/content?path=${encodeURIComponent(path)}`

// '/notes/a b.png' -> '/file-browser/notes/a%20b.png?mode=preview'
export const filePreviewUrl = (path) =>
  `/file-browser${path.split('/').map(encodeURIComponent).join('/')}?mode=preview`

// Uploads into /worktrees/uploads and returns its File API path,
// e.g. 'photo.png' -> '/uploads/photo.png'. A file of the same name is replaced.
// Any other existing folder works as dir too.
// axios is only for the progress; fetch can send the same FormData. Either way,
// let the browser set the multipart Content-Type and boundary.
export async function upload(file, onProgress, signal) {
  // The folder API reports an error when the folder exists; that is expected.
  await fetch('/file-api/api/folders', withJson('POST', { dir: '/', name: 'uploads' }))
  const body = new FormData()
  body.append('file', file)
  const res = await axios.post('/file-api/api/upload', body, {
    params: { dir: '/uploads/' },
    signal,
    onUploadProgress: (event) => {
      if (event.total) onProgress(Math.round((event.loaded * 100) / event.total))
    }
  })
  return res.data.file.path
}
