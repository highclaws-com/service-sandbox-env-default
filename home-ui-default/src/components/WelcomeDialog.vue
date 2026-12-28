<template>
  <div v-if="open" class="veil">
    <div class="welcome" role="dialog" aria-modal="true">
      <!-- Claw peeking over the dialog's top edge, as on the login page. -->
      <img :src="clawImage" class="welcome-claw" :alt="t('claw_alt')">
      <span class="welcome-stamp">✂ DEMO</span>
      <LanguagePicker class="welcome-language" />
      <h2>{{ t('welcome_title') }}</h2>
      <p>{{ t('welcome_body') }}</p>
      <label class="check">
        <input v-model="hide" type="checkbox"> {{ t('welcome_hide') }}
      </label>
      <button class="send" @click="close">{{ t('welcome_ok') }}</button>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useTranslation } from 'i18next-vue'
import LanguagePicker from './LanguagePicker.vue'
import clawImage from '../assets/cute-claw-normal.png'

const { t } = useTranslation()

const HIDE_KEY = 'home.welcome.hidden'

const open = ref(
  localStorage.getItem(HIDE_KEY) !== 'true' &&
  sessionStorage.getItem(HIDE_KEY) !== 'true'
)
const hide = ref(false)

function close() {
  // Even with “Don't show this again” unchecked, save the dismissal in
  // sessionStorage so a live reload won't reopen the welcome dialog.
  const storage = hide.value ? localStorage : sessionStorage
  storage.setItem(HIDE_KEY, 'true')
  open.value = false
}
</script>
