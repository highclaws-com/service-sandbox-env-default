import { ref, watch } from 'vue'
import { state } from './store'

const retryDelay = 3000
const outdated = ref(false)
let loaded
let events

// If the tab is visible, then listen for new builds, else stop listening.
function connect() {
  events?.close()
  const firstLoad = !loaded
  // visible => hidden: keep the stream closed.
  // hidden => visible, or first load (even if hidden): open a new stream.
  if (firstLoad || !document.hidden) {
    // SSE: one HTTP GET whose response stays open, so the server keeps sending.
    events = new EventSource('/page-version')
    events.onmessage = ({ data }) => {
      loaded ??= data
      outdated.value = data !== loaded
      // When the page first loads IN A HIDDEN TAB, save `data`,
      // then close the stream to free up the connection.
      if (document.hidden) events.close()
    }
    events.onerror = () => {
      events.close()
      setTimeout(connect, retryDelay)
    }
  }
}

// If the tab becomes hidden or visible, then run connect() again.
document.addEventListener('visibilitychange', connect)
connect()

const liveReloadHoldOff = () =>
  state.voice || state.drafting || Object.keys(state.runs).length > 0

// If there is a new build and nothing holds it off, then reload the page.
watch(
  () => outdated.value && !liveReloadHoldOff(),
  (shouldReload) => { if (shouldReload) window.location.reload() }
)
