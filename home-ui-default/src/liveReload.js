import { state } from './store'

const retryDelay = 3000
const { pageVersion } = document.documentElement.dataset
let retryTimer
let events

const liveReloadHoldOff = () =>
  state.voice || state.drafting || Object.keys(state.runs).length > 0

// If the tab is visible, then listen for new builds, else stop listening.
function connect() {
  clearTimeout(retryTimer)
  events?.close()
  // visible => hidden: keep the stream closed.
  // hidden => visible: open a new stream.
  if (pageVersion && !document.hidden) {
    // SSE: one HTTP GET whose response stays open, so the server keeps sending.
    events = new EventSource('/page-version')
    events.onmessage = ({ data }) => {
      // If there is a new build and nothing holds it off, then reload the page.
      if (data !== pageVersion && !liveReloadHoldOff()) {
        events.close()
        window.location.reload()
      }
    }
    events.onerror = () => {
      events.close()
      retryTimer = setTimeout(connect, retryDelay)
    }
  }
}

// If the tab becomes hidden or visible, then run connect() again.
document.addEventListener('visibilitychange', connect)
connect()
