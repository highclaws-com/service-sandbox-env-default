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
    <iframe class="screen" src="/web-browser-webrtc/?cast=1&mute_chat=1"></iframe>
  </SideDrawer>
</template>

<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import i18next from 'i18next'
import { useTranslation } from 'i18next-vue'
import { listTabs, switchTab, closeTab, newTab, resolveCachedFavicon } from '../api'
import SideDrawer from './SideDrawer.vue'

defineEmits(['close'])
const { t } = useTranslation()

// Page tabs of the shared browser: [{id, title, url, faviconUrl, visible}].
const tabs = ref([])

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
  () => tabs.value.find((tab) => tab.visible)?.id,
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

onMounted(loadTabs)
const timer = setInterval(loadTabs, 3000)
onUnmounted(() => clearInterval(timer))
</script>
