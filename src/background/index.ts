import {
  buildSavedJobRecord,
  createJobId,
  createSerializedQueue,
  normalizeUrlPath,
  type SavedJobsMap,
  type TabDataMap,
} from '@/lib/jobs'
import type { WorkDetail } from '@/contentScript/104'

console.log('background is running')

const enqueueSessionWrite = createSerializedQueue()
const enqueueLocalWrite = createSerializedQueue()

function getSessionTabData(): Promise<TabDataMap> {
  return new Promise((resolve) => {
    chrome.storage.session.get(['tabData'], (result) => {
      resolve((result.tabData as TabDataMap) || {})
    })
  })
}

function setSessionTabData(tabData: TabDataMap): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.session.set({ tabData }, () => resolve())
  })
}

function getLocalSavedJobs(): Promise<SavedJobsMap> {
  return new Promise((resolve) => {
    chrome.storage.local.get(['savedJobs'], (result) => {
      resolve((result.savedJobs as SavedJobsMap) || {})
    })
  })
}

function setLocalSavedJobs(savedJobs: SavedJobsMap): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ savedJobs }, () => resolve())
  })
}

function notifyJobUpdate() {
  try {
    const maybePromise = chrome.runtime.sendMessage({ type: 'updateJob' }) as
      | Promise<unknown>
      | undefined
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {
        // Side panel may be closed; ignore receiving end errors
      })
    }
  } catch {
    // Ignore when no receiver is listening
  }
}

async function handleSaveData(tabId: number, workDetail: WorkDetail) {
  const normalizedPath = normalizeUrlPath(workDetail.urlPath)
  const jobId = createJobId(workDetail.type, normalizedPath)
  const normalizedDetail = {
    ...workDetail,
    id: jobId,
    urlPath: normalizedPath,
  }

  await enqueueSessionWrite(async () => {
    const tabData = await getSessionTabData()
    tabData[tabId] = normalizedDetail
    await setSessionTabData(tabData)
    console.log(`Data saved for tab ${tabId}`)
  })

  // Refresh stored metadata if this job is already bookmarked
  await enqueueLocalWrite(async () => {
    const savedJobs = await getLocalSavedJobs()
    const existing = savedJobs[jobId]
    if (existing) {
      savedJobs[jobId] = buildSavedJobRecord(
        normalizedDetail,
        existing,
        existing.savedAt,
      )
      await setLocalSavedJobs(savedJobs)
    }
  })

  notifyJobUpdate()
}

async function handleSaveBookmark(workDetail: WorkDetail) {
  const normalizedPath = normalizeUrlPath(workDetail.urlPath)
  const jobId = createJobId(workDetail.type, normalizedPath)

  const savedJob = await enqueueLocalWrite(async () => {
    const savedJobs = await getLocalSavedJobs()
    const nextRecord = buildSavedJobRecord(workDetail, savedJobs[jobId])
    savedJobs[jobId] = nextRecord
    await setLocalSavedJobs(savedJobs)
    return nextRecord
  })

  notifyJobUpdate()
  return savedJob
}

async function handleRemoveBookmark(jobId: string) {
  await enqueueLocalWrite(async () => {
    const savedJobs = await getLocalSavedJobs()
    if (savedJobs[jobId]) {
      delete savedJobs[jobId]
      await setLocalSavedJobs(savedJobs)
    }
  })

  notifyJobUpdate()
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'COUNT') {
    console.log(
      'background has received a message from popup, and count is ',
      request?.count,
    )
  }
  if (request.type === 'saveData') {
    if (request.workDetail) {
      const tabId = sender.tab?.id || 0
      handleSaveData(tabId, request.workDetail)
        .then(() => sendResponse({ status: 'Data saved' }))
        .catch((error) => sendResponse({ error: String(error) }))
      return true
    }
  }
  if (request.type === 'saveBookmark') {
    if (request.workDetail) {
      handleSaveBookmark(request.workDetail)
        .then((savedJob) => sendResponse({ status: 'Bookmark saved', savedJob }))
        .catch((error) => sendResponse({ error: String(error) }))
      return true
    }
  }
  if (request.type === 'removeBookmark') {
    if (request.jobId) {
      handleRemoveBookmark(request.jobId)
        .then(() => sendResponse({ status: 'Bookmark removed' }))
        .catch((error) => sendResponse({ error: String(error) }))
      return true
    }
  }
  if (request.type === 'geocode') {
    const geocodeUrl = 'https://maps.googleapis.com/maps/api/geocode/json'
    const apiKey = '***REMOVED***'

    const addr = request.addr

    chrome.storage.local.get(['addressCache'], function (result) {
      const addressCache = result.addressCache || {}

      if (addressCache[addr]) {
        sendResponse({ coords: addressCache[addr] })
      } else {
        fetch(
          `${geocodeUrl}?address=${encodeURIComponent(addr)}&key=${apiKey}`,
        )
          .then((response) => response.json())
          .then((data) => {
            if (data.status === 'OK') {
              const location = data.results[0].geometry.location
              addressCache[addr] = location

              chrome.storage.local.set(
                { addressCache: addressCache },
                function () {
                  sendResponse({ coords: location })
                },
              )
            } else {
              sendResponse({ error: 'Geocoding failed' })
            }
          })
          .catch((error) => {
            sendResponse({ error: error.message })
          })
      }
    })
    return true
  }
})

chrome.tabs.onRemoved.addListener((tabId) => {
  enqueueSessionWrite(async () => {
    const tabData = await getSessionTabData()
    if (tabData[tabId]) {
      delete tabData[tabId]
      await setSessionTabData(tabData)
      console.log(`Data for tab ${tabId} removed`)
      notifyJobUpdate()
    }
  })
})

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error(error))
