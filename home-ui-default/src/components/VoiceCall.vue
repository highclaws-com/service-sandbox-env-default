<template>
  <button type="button" class="send hang-up" :class="connected ? 'stop' : 'dialing'"
    :title="label" @click="hangUp">
    {{ connected ? '👋' : '⏳' }} {{ label }}
    <span v-if="connected" class="voice-bars" aria-hidden="true">
      <i v-for="(level, i) in voiceBarsLevels" :key="i" :style="{ height: `${level * 100}%` }"></i>
    </span>
  </button>
  <audio ref="audio" autoplay></audio>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useTranslation } from 'i18next-vue'
import { voiceSession } from '../api'
import { state, send, steer } from '../store'

const { t } = useTranslation()
const audio = ref(null)
const connected = ref(false)
const label = computed(() => t(connected.value ? 'voice_end' : 'voice_cancel'))
const controller = new AbortController()
const peer = new RTCPeerConnection()
const events = peer.createDataChannel('oai-events')
const voiceBarsAudioContext = new AudioContext()
const voiceBarsAnalyser = new AnalyserNode(voiceBarsAudioContext, {
  fftSize: 128, minDecibels: -80, maxDecibels: -30
})
const voiceBarsBins = new Uint8Array(voiceBarsAnalyser.frequencyBinCount)
const VOICE_BARS_BIN_INDEXES = [3, 2, 1, 2, 3]
const voiceBarsLevels = ref(VOICE_BARS_BIN_INDEXES.map(() => 0))
const VoiceInstructions =
  'This message was spoken in a live voice call and may contain mis-hearings. ' +
  'A voice model reads your reply aloud, so answer in short plain text without ' +
  'markdown. When asked to read something aloud, reply with its full text ' +
  'instead of generating audio, which the call cannot play.'
let working = false
// Tracks the last accepted request, so that the answer goes to the follow-up.
let delegationId

function hangUp() {
  if (!controller.signal.aborted) state.voice = false
}

function drawVoiceBars() {
  if (controller.signal.aborted) return
  voiceBarsAnalyser.getByteFrequencyData(voiceBarsBins)
  voiceBarsLevels.value = VOICE_BARS_BIN_INDEXES.map((index) => voiceBarsBins[index] / 255)
  requestAnimationFrame(drawVoiceBars)
}

function speak(id, answer) {
  const encoder = new TextEncoder()
  const buffer = new Uint8Array(500)
  while (answer && events.readyState === 'open') {
    const { read } = encoder.encodeInto(answer, buffer)
    events.send(JSON.stringify({
      type: 'delegation.context.append',
      delegation_item_id: id,
      channel: 'speakable',
      content: [{ type: 'input_text', text: answer.slice(0, read) }]
    }))
    answer = answer.slice(read)
  }
}

async function handleEvent({ type, item, error }) {
  if (type === 'error') throw new Error(error.message)
  if (type === 'session.closed') return hangUp()
  if (type !== 'delegation.created' || item?.type !== 'delegation' || item.target !== 'client') return
  const text = item.content?.filter((p) => p.type === 'input_text').map((p) => p.text).join('')
  if (!item.id || !text?.trim() || controller.signal.aborted) return
  if (working) {
    try {
      await steer(text)
      delegationId = item.id
    } catch {
      speak(item.id, t('voice_busy'))
    }
  } else {
    working = true
    delegationId = item.id
    const answer = await send(text, controller.signal, VoiceInstructions)
    working = false
    speak(delegationId, answer || t('voice_incomplete'))
  }
}

function fail(error) {
  if (controller.signal.aborted) return
  hangUp()
  const key = error.name === 'NotAllowedError' || error.name === 'NotFoundError'
    ? 'voice_microphone'
    : error.message
  nextTick(() => alert(t([key, 'voice_failed'])))
}

events.onmessage = ({ data }) => handleEvent(JSON.parse(data)).catch(fail)
events.onopen = () => {
  connected.value = true
  drawVoiceBars()
}
events.onclose = hangUp
peer.onconnectionstatechange = () => {
  if (['failed', 'disconnected'].includes(peer.connectionState)) hangUp()
}
peer.ontrack = ({ track }) => { audio.value.srcObject = new MediaStream([track]) }

async function startCall() {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
  const [track] = mic.getAudioTracks()
  if (controller.signal.aborted) return track.stop()
  track.onended = hangUp
  peer.addTrack(track, mic)
  voiceBarsAudioContext.createMediaStreamSource(mic).connect(voiceBarsAnalyser)
  await peer.setLocalDescription()
  if (peer.iceGatheringState !== 'complete') await new Promise((resolve) => {
    peer.onicecandidate = ({ candidate }) => { if (!candidate) resolve() }
    setTimeout(resolve, 1500)
  })
  const { sdp } = await voiceSession(peer.localDescription.sdp, controller.signal)
  await peer.setRemoteDescription({ type: 'answer', sdp })
}

onMounted(() => startCall().catch(fail))
onUnmounted(() => {
  controller.abort()
  peer.getSenders().forEach((sender) => sender.track?.stop())
  if (events.readyState === 'open') events.send(JSON.stringify({ type: 'session.close' }))
  peer.close()
  voiceBarsAudioContext.close()
})
</script>
