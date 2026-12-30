<template>
  <SideDrawer :title="`🖥️ ${t('browser')}`" @refresh="loadTabs" @close="$emit('close')">
    <p class="muted">{{ t('browser_hint') }}</p>
    <div ref="strip" class="tabs" @wheel="onWheel">
      <div v-for="tab in tabs" :key="tab.id" class="tab" :class="{ on: tab.visible }">
        <button class="tab-pick" :title="tab.url" @click="show(tab.id)">
          <img v-if="tab.faviconUrl" :src="resolveCachedFavicon(tab.faviconUrl)" alt="">
          <span class="tab-title">{{ tab.title || tab.url }}</span>
        </button>
        <button class="tab-close" :title="t('close_tab')" @click="close(tab.id)">✕</button>
      </div>
      <button class="tab-new" :title="t('new_tab')" :disabled="opening" @click="open">+</button>
    </div>
    <!-- Shared browser stream URI; keep unchanged. Shows the active tab.
         cast=1 hides Neko's header, side panel, and controls but keeps mouse
         and keyboard input; mute_chat=1 disables chat sounds. -->
    <iframe class="screen" :class="{ fullscreen: state.drawer === 'fullscreen' }"
      src="/web-browser-webrtc/?cast=1&mute_chat=1"></iframe>
    <button v-if="state.drawer === 'fullscreen'" class="chip exit-fullscreen"
      :title="t('exit_fullscreen')" @click="state.drawer = 'browser'">✕</button>
    <div class="screen-tools">
      <button class="chip" @click="paste">📋 {{ t('paste') }}</button>
      <button class="chip" @click="state.drawer = 'fullscreen'">📺 {{ t('fullscreen') }}</button>
      <label class="chip keyboard">
        ⌨️ {{ t('show_keyboard') }}
        <textarea
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          @focus="$event.target.value = BACKSPACE_BAIT"
          @input="onType"
          @compositionend="onType"
        ></textarea>
      </label>
    </div>
  </SideDrawer>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import i18next from 'i18next'
import { useTranslation } from 'i18next-vue'
import {
  listTabs, switchTab, closeTab, newTab, typeText, pressKey, resolveCachedFavicon
} from '../api'
import { state } from '../store'
import SideDrawer from './SideDrawer.vue'

defineEmits(['close'])
const { t } = useTranslation()

// Page tabs of the shared browser: [{id, title, url, faviconUrl, visible}].
const tabs = ref([])
const activeId = computed(() => tabs.value.find((tab) => tab.visible)?.id)

// Tab strip scrolls sideways with no visible scrollbar.
const strip = ref(null)

// Vertical mouse wheel scrolls the strip horizontally.
function onWheel(e) {
  const el = strip.value
  if (!el || el.scrollWidth <= el.clientWidth) return
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
  e.preventDefault()
  el.scrollLeft += e.deltaY
}

async function loadTabs() {
  tabs.value = (await listTabs()).filter((tab) => tab.type === 'page')
}

// Only when the active tab has switched, scroll the strip to it. Doing this on
// every refresh would pull the strip back while the user is scrolling it.
watch(
  activeId,
  () => {
    strip.value?.querySelector('.tab.on')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth'
    })
  },
  { flush: 'post' }
)

async function show(id) {
  await switchTab(id)
  await loadTabs()
}

async function close(id) {
  await closeTab(id)
  await loadTabs()
}

// Opens Google in a new tab using the page's mood and language, then shows it.
// gl=us keeps the sandbox's location off the Google homepage; Google needs an
// explicit hl only for English (same as ui_web_browser).
const DARK_THEMES = ['night']
const opening = ref(false)

async function open() {
  if (opening.value) return
  opening.value = true
  try {
    const language = i18next.language || 'en-US'
    const url = language === 'en-US'
      ? `https://www.google.com/?hl=${language}&gl=us`
      : 'https://www.google.com/?gl=us'
    const theme = document.documentElement.dataset.theme || 'paper'
    const colorScheme = DARK_THEMES.includes(theme) ? 'dark' : 'light'
    const result = await newTab(url, colorScheme, language)
    if (result?.id) await switchTab(result.id)
    await loadTabs()
  } finally {
    opening.value = false
  }
}

let inputQueue = Promise.resolve()

function queueInput(request, value) {
  const id = activeId.value
  const run = () => request(id, value)
  inputQueue = inputQueue.then(run, run)
  return inputQueue
}

async function paste() {
  const text = await navigator.clipboard.readText()
    .catch(() => alert(t('paste_failed')))
  if (text) await queueInput(typeText, text)
}

// Zero-width space kept in the hidden textarea so Backspace has something to
// delete ('\u200B' -> ''); an empty box fires no `input` event.
const BACKSPACE_BAIT = '\u200B'

async function onType({ target, isComposing }) {
  // Wait for IME ('ni' -> '你好') so partial input isn't sent or wiped.
  if (!isComposing) {
    const { value } = target
    const text = value.replace(BACKSPACE_BAIT, '')
    target.value = BACKSPACE_BAIT
    if (text === '\n') {
      await queueInput(pressKey, 'Enter')
    } else if (text) {
      await queueInput(typeText, text)
    } else if (!value) {
      await queueInput(pressKey, 'Backspace')
    }
  }
}

onMounted(loadTabs)
const timer = setInterval(loadTabs, 3000)
onUnmounted(() => clearInterval(timer))
</script>
