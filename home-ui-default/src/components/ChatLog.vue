<template>
  <section ref="scroller" class="log" @scroll="loadOlderIfAtTop">
    <div v-if="!entries.length" class="empty">
      <img v-if="agent" :src="agent.avatar" class="empty-avatar" alt="">
      <h2>{{ t('empty_title') }}</h2>
      <p>{{ t('empty_body', { name: agent?.name }) }}</p>
    </div>

    <template v-for="(e, i) in entries" :key="keyOf(e)">
      <!-- A message: avatar and name only when the speaker changes, like Discord. -->
      <article v-if="e.kind === 'text'" class="msg" :class="[e.who, { grouped: grouped(i) }]">
        <div class="msg-side">
          <template v-if="!grouped(i)">
            <img v-if="e.who === 'agent'" :src="agent?.avatar" class="avatar" alt="">
            <img v-else :src="userAvatarUrl" class="avatar" alt="">
          </template>
        </div>
        <div class="msg-body">
          <header v-if="!grouped(i)">
            <strong :style="e.who === 'agent' ? { color: agent?.color } : null">
              {{ e.who === 'agent' ? agent?.name : t('you') }}
            </strong>
            <time>{{ clock(e.ts) }}</time>
          </header>
          <div v-if="e.who === 'agent'" class="md" :class="{ streaming: e.streaming }"
            v-html="renderMarkdown(e.text)"></div>
          <div v-else class="plain">{{ e.text }}</div>
          <span v-if="e.reaction" :key="e.reaction" class="reaction">{{ e.reaction }} 1</span>
        </div>
      </article>

      <div v-else-if="e.kind === 'tool'" class="tool" :class="e.status">
        <span class="tool-icon">{{ TOOL_ICONS[e.status] }}</span>
        <code>{{ e.name }}</code>
        <span v-if="e.preview" class="tool-preview">{{ e.preview }}</span>
        <span class="tool-status">{{ t(`tool_${e.status}`) }}</span>
      </div>

      <div v-else-if="e.kind === 'approval'" class="approval">
        <p>⚠️ {{ t('approval_title', { name: agent?.name }) }}</p>
        <p v-if="e.description" class="muted">{{ e.description }}</p>
        <pre v-if="e.command">{{ e.command }}</pre>
        <div v-if="!e.answer" class="approval-actions">
          <button v-for="c in e.choices" :key="c" class="chip" :class="{ danger: c === 'deny' }"
            @click="answerApproval(e, c)">
            {{ t(`choice_${c}`) }}
          </button>
        </div>
        <p v-else class="muted">{{ t('approval_answer', { choice: t(`choice_${e.answer}`) }) }}</p>
      </div>

      <p v-else-if="e.kind === 'error'" class="error">💥 {{ e.text }}</p>
    </template>

    <p v-if="typing" class="typing">
      <span class="dots"><i></i><i></i><i></i></span>
      {{ t('typing', { name: agent?.name }) }}
    </p>
    <slot />
  </section>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useTranslation } from 'i18next-vue'
import { state, currentAgent, answerApproval, loadOlder } from '../store'
import { renderMarkdown } from '../markdown'
import { agentLook, userAvatarUrl } from '../avatar'

const { t } = useTranslation()

// Tool card icon per status.
const TOOL_ICONS = { running: '⚙️', done: '✔️', failed: '✖️' }

const agent = computed(() => currentAgent() && agentLook(currentAgent(), t))
const entries = computed(() => state.entries[state.sessionId] || [])
// "… is typing" shows while the agent works but has no message streaming.
const typing = computed(() =>
  Boolean(state.runs[state.sessionId]) && !entries.value.at(-1)?.streaming
)
const scroller = ref(null)

// Consecutive text messages from the same speaker share one header.
const grouped = (i) => {
  const prev = entries.value[i - 1]
  const e = entries.value[i]
  return prev?.kind === 'text' && prev.who === e.who && e.ts - prev.ts < 300
}

// Seconds since epoch -> local '14:05'.
const clock = (ts) =>
  ts ? new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''

const keys = new WeakMap()
function keyOf(entry) {
  if (!keys.has(entry)) keys.set(entry, Symbol())
  return keys.get(entry)
}

// Chats loading now (can be several), so that no page is loaded twice.
const loadingOlder = new WeakSet()
// Loads older messages, e.g. c1 Alice: hi, c2 Bob: hey, c3 Alice: lunch?
//   open: c2, c3, next_cursor = c2 -> scroll up: c1, next_cursor = null
async function loadOlderIfAtTop() {
  const list = entries.value
  if (!loadingOlder.has(list)) {
    loadingOlder.add(list)
    try {
      while (
        entries.value === list &&
        scroller.value.scrollTop < 300 &&
        state.cursors[state.sessionId]
      ) {
        await loadOlder()
        await nextTick()
      }
    } finally {
      loadingOlder.delete(list)
    }
  }
}

watch(
  () => [
    entries.value, // changes when the user opens a chat
    entries.value[0], // changes when older messages load; entries.value does not
    entries.value.length,
    entries.value.at(-1)?.text,
    typing.value
  ],
  async ([list, first], [oldList, oldFirst]) => {
    const el = scroller.value
    if (list !== oldList) {
      // The user opened a chat: jump to the newest message.
      await nextTick()
      el.scrollTop = el.scrollHeight
      await loadOlderIfAtTop()
    } else if (oldFirst && first !== oldFirst) {
      // Older messages were added at the top: keep the same message on screen.
      const bubble = el.firstElementChild
      const bottom = () => bubble.offsetTop + bubble.offsetHeight
      const distance = el.scrollTop - bottom()
      await nextTick()
      el.scrollTop = distance + bottom()
    } else {
      // Keep the newest message in view while it streams, unless the user
      // scrolled up to read older ones.
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160
      await nextTick()
      if (nearBottom) el.scrollTop = el.scrollHeight
    }
  }
)
</script>
