import {
  ADDRESS_CACHE_STORAGE_KEY,
  GOOGLE_MAPS_API_KEY_STORAGE_KEY,
  resolveAddress,
  type Coords,
} from '@/lib/geocoding'
import type { WorkDetail } from '@/contentScript/104'

console.log('background is running')

function notifyJobUpdate() {
  chrome.runtime.sendMessage({ type: 'updateJob' }, () => {
    // Ignore errors when no extension page (e.g. side panel) is open to receive updates
    void chrome.runtime.lastError
  })
}

function getAddressCache(): Promise<Record<string, Coords>> {
  return new Promise((resolve) => {
    chrome.storage.local.get([ADDRESS_CACHE_STORAGE_KEY], (result) => {
      resolve((result[ADDRESS_CACHE_STORAGE_KEY] as Record<string, Coords>) || {})
    })
  })
}

function setAddressCache(cache: Record<string, Coords>): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [ADDRESS_CACHE_STORAGE_KEY]: cache }, () => {
      resolve()
    })
  })
}

function getGoogleApiKey(): Promise<string> {
  return new Promise((resolve) => {
    chrome.storage.sync.get([GOOGLE_MAPS_API_KEY_STORAGE_KEY], (result) => {
      const value = result[GOOGLE_MAPS_API_KEY_STORAGE_KEY]
      resolve(typeof value === 'string' ? value : '')
    })
  })
}

function getTabData(): Promise<Record<number, WorkDetail>> {
  return new Promise((resolve) => {
    chrome.storage.session.get(['tabData'], (result) => {
      resolve((result.tabData as Record<number, WorkDetail>) || {})
    })
  })
}

function setTabData(tabData: Record<number, WorkDetail>): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.session.set({ tabData }, () => {
      resolve()
    })
  })
}

// Serializes read-modify-write cycles on session tabData so concurrent
// saves, retries and tab removals cannot overwrite each other.
let tabDataLock: Promise<unknown> = Promise.resolve()

function updateTabData<T>(
  mutate: (tabData: Record<number, WorkDetail>) => T | Promise<T>,
): Promise<T> {
  const run = tabDataLock.then(async () => {
    const tabData = await getTabData()
    const result = await mutate(tabData)
    await setTabData(tabData)
    return result
  })
  tabDataLock = run.catch(() => undefined)
  return run
}

function geocodeAddress(addr: string) {
  return resolveAddress(addr, {
    getCache: getAddressCache,
    setCache: setAddressCache,
    getGoogleApiKey,
  })
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'COUNT') {
    console.log('background has received a message from popup, and count is ', request?.count)
    return false
  }

  if (request.type === 'saveData') {
    if (!request.workDetail) {
      sendResponse({ error: 'Missing workDetail' })
      return false
    }

    const tabId = sender.tab?.id ?? request.tabId ?? 0
    const workDetail = request.workDetail as WorkDetail

    updateTabData((tabData) => {
      tabData[tabId] = workDetail
    })
      .then(() => {
        console.log(`Data saved for tab ${tabId}`)
        sendResponse({ status: 'Data saved' })
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : 'Failed to save tab data'
        sendResponse({ error: message })
      })

    return true
  }

  if (request.type === 'geocode') {
    const addr = typeof request.addr === 'string' ? request.addr : ''

    geocodeAddress(addr)
      .then((result) => {
        sendResponse(result)
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : 'Geocoding failed'
        sendResponse({ error: message })
      })

    return true
  }

  if (request.type === 'retryGeocode') {
    const tabId = Number(request.tabId)
    if (!Number.isFinite(tabId)) {
      sendResponse({ error: 'Invalid tabId' })
      return false
    }

    ;(async () => {
      const existingJob = (await getTabData())[tabId]
      if (!existingJob) {
        sendResponse({ error: 'Job entry no longer exists.' })
        return
      }

      await updateTabData((tabData) => {
        const job = tabData[tabId]
        if (job) {
          tabData[tabId] = { ...job, geocodeStatus: 'pending', geocodeError: null }
        }
      })
      notifyJobUpdate()

      const result = await geocodeAddress(existingJob.addr || '')
      const found = await updateTabData((tabData) => {
        const latestJob = tabData[tabId]
        if (!latestJob) return false
        tabData[tabId] = result.coords
          ? { ...latestJob, coords: result.coords, geocodeStatus: 'success', geocodeError: null }
          : {
              ...latestJob,
              coords: null,
              geocodeStatus: 'error',
              geocodeError: result.error || 'Geocoding failed.',
            }
        return true
      })
      if (!found) {
        sendResponse({ error: 'Job tab was closed during geocoding.' })
        return
      }
      notifyJobUpdate()
      sendResponse(result)
    })().catch((error) => {
      const message = error instanceof Error ? error.message : 'Retry geocoding failed'
      sendResponse({ error: message })
    })

    return true
  }

  return false
})

chrome.tabs.onRemoved.addListener((tabId) => {
  let removed = false
  updateTabData((tabData) => {
    if (tabData[tabId]) {
      delete tabData[tabId]
      removed = true
    }
  })
    .then(() => {
      if (removed) {
        console.log(`Data for tab ${tabId} removed`)
        notifyJobUpdate()
      }
    })
    .catch((error) => console.error(error))
})

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error(error))
