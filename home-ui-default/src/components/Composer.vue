<template>
  <form
    class="composer"
    :class="{ 'drag-over': dragDepth > 0, 'on-call': state.voice }"
    @submit.prevent="submit"
    @dragenter="dragEnter"
    @dragover="dragOver"
    @dragleave="dragDepth = Math.max(0, dragDepth - 1)"
    @drop="drop"
  >
    <!-- Profile picker: who this message goes to. -->
    <div class="who">
      <button type="button" class="who-button" :title="t('talking_to')" @click="pickerOpen = !pickerOpen">
        <img v-if="agent" :src="agent.avatar" alt="">
      </button>
      <div v-if="pickerOpen" class="who-shade" @click="pickerOpen = false"></div>
      <ul v-if="pickerOpen" class="who-menu">
        <li v-for="a in looks" :key="a.id" :class="{ on: a.id === state.profile }"
          @click="choose(a.id)">
          <img :src="a.avatar" alt="">
          <span :style="{ color: a.color }">{{ a.name }}</span>
        </li>
      </ul>
    </div>

    <div class="field">
      <div v-if="files.length" class="file-tags">
        <div v-for="item in files" :key="item.id" class="file-tag">
          <div class="file-row">
            <a class="file-name" :href="item.path && filePreviewUrl(item.path)"
              target="_blank" rel="noopener" :title="item.file.name">📎 {{ item.file.name }}</a>
            <span v-if="item.status === 'pending'" class="muted">{{ t('pending') }}</span>
            <span v-else-if="item.status === 'uploading'">{{ item.progress }}%</span>
            <span v-else>{{ item.status === 'success' ? '✔️' : '✖️' }}</span>
            <button type="button" :title="t('remove')" @click="remove(item)">✕</button>
          </div>
          <div class="file-track">
            <div class="file-bar" :class="item.status" :style="{ width: barWidth(item) }"></div>
          </div>
          <p v-if="item.error" class="file-error">{{ t(item.error) }}</p>
        </div>
      </div>
      <textarea
        ref="input"
        v-model="text"
        rows="1"
        :placeholder="t('placeholder', { name: agent?.name })"
        @keydown.enter.exact.prevent="submit"
        @input="grow"
      ></textarea>
    </div>

    <label class="chip attach" :title="t('attach')">
      📎<input type="file" multiple hidden @change="addFiles($event.target.files); $event.target.value = ''">
    </label>
    <VoiceCall v-if="state.voice" />
    <button v-else-if="hasCodex" type="button" class="chip attach"
      :title="t('voice_start')" :aria-label="t('voice_start')"
      :disabled="busy || !currentAgent()?.model" @click="state.voice = true">🎙️</button>
    <button v-else type="button" class="chip attach"
      :title="t('voice_start')" :aria-label="t('voice_start')"
      @click="$event.view.alert(t('voice_unassigned'))">🔇</button>
    <button v-if="busy && !canSend" type="button" class="send stop" @click="stop">■ {{ t('stop') }}</button>
    <button v-else class="send" :disabled="!canSend">{{ t('send') }} ➤</button>
  </form>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useTranslation } from 'i18next-vue'
import { state, currentAgent, selectProfile, send, steer, stop } from '../store'
import { upload, filePreviewUrl } from '../api'
import { agentLook } from '../avatar'
import VoiceCall from './VoiceCall.vue'

const { t } = useTranslation()

const agent = computed(() => currentAgent() && agentLook(currentAgent(), t))
const hasCodex = computed(() => state.agents.some((a) => a.model?.provider === 'openai-codex'))
// Every profile as shown in the picker: [{id, name, avatar, color}].
const looks = computed(() => state.agents.map((a) => agentLook(a, t)))
const busy = computed(() => Boolean(state.runs[state.sessionId]))
const text = ref('')
// Files picked to attach to the next message.
const files = ref([])
let nextFileId = 0
let uploading = false
const sending = ref(0)
const canSend = computed(() =>
  !state.voice && (text.value.trim() || files.value.length) &&
  files.value.every((item) => item.status === 'success')
)
// If there is text, a file, or a message being sent, then set state.drafting
// to true, else to false.
watch(
  () => Boolean(text.value || files.value.length || sending.value),
  (drafting) => { state.drafting = drafting }
)
const dragDepth = ref(0)
const pickerOpen = ref(false)
const input = ref(null)

function dragEnter(event) {
  if (event.dataTransfer.types.includes('Files')) {
    event.preventDefault()
    dragDepth.value += 1
  }
}

function dragOver(event) {
  if (event.dataTransfer.types.includes('Files')) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
}

function drop(event) {
  dragDepth.value = 0
  if (event.dataTransfer.types.includes('Files')) {
    event.preventDefault()
    if (event.dataTransfer.files.length && !state.voice) {
      addFiles(event.dataTransfer.files)
      input.value.focus()
    }
  }
}

function addFiles(picked) {
  for (const file of picked) {
    files.value.push({ id: nextFileId++, file, status: 'pending', progress: 0 })
  }
  processUploads()
}

async function processUploads() {
  if (uploading) return
  uploading = true
  let item
  while ((item = files.value.find((f) => f.status === 'pending'))) {
    item.status = 'uploading'
    item.abortController = new AbortController()
    try {
      item.path = await upload(
        item.file,
        (progress) => { item.progress = progress },
        item.abortController.signal
      )
      item.status = 'success'
      item.progress = 100
    } catch (err) {
      item.status = 'error'
      item.error = err.response?.data?.code === 'STORAGE_FULL'
        ? 'storage_full'
        : 'upload_failed'
    }
  }
  uploading = false
}

function remove(item) {
  item.abortController?.abort()
  files.value = files.value.filter((f) => f !== item)
}

const barWidth = (item) => (item.status === 'error' ? '100%' : `${item.progress}%`)

async function choose(id) {
  pickerOpen.value = false
  await selectProfile(id)
}

// Textarea grows with its content up to the CSS max-height; only text
// taller than that scrolls, e.g. 3 lines -> no scrollbar, 20 lines -> scrollbar.
function grow() {
  const el = input.value
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
  el.style.overflowY = el.scrollHeight > el.clientHeight ? 'auto' : 'hidden'
}

async function submit() {
  if (!canSend.value) return
  // The agent reads attachments from disk: 'hi' -> 'hi\nAttached file: /worktrees/uploads/a.png'.
  const message = [
    text.value.trim(),
    ...files.value.map((item) => t('attached', { path: `/worktrees${item.path}` }))
  ].join('\n').trim()
  const draft = { text: text.value, files: files.value }
  sending.value++
  text.value = ''
  files.value = []
  await nextTick()
  grow()
  if (busy.value) {
    await steer(message).catch(async (err) => {
      // On error, put the draft back in the box.
      text.value = draft.text
      files.value = draft.files
      await nextTick()
      grow()
      alert(err.message)
    })
  } else {
    // Failures inside a turn show in the chat; this catches the rest, e.g. creating the chat.
    await send(message).catch((err) => alert(err.message))
  }
  sending.value--
}
</script>
