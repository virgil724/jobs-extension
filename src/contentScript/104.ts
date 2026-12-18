import type { Coords, GeocodeStatus } from '@/lib/geocoding'

export interface WorkDetail {
  type: string
  coords: Coords | null
  geocodeStatus?: GeocodeStatus
  geocodeError?: string | null
  urlPath: string
  jobTitle: string
  pay: string
  addr: string
  workType: string
  workCata: string[]
  jd: string
  reqs: Record<string, string>
}

interface Selectors {
  jobTitle: string[]
  pay: string[]
  addr: string[]
  workCata: string[]
  workType: string[]
  jd: string[]
  reqs: string[]
}

const HYDRATION_TIMEOUT_MS = 10000

function queryFirstElement(selectors: string[]): Element | null {
  for (const selector of selectors) {
    const element = document.querySelector(selector)
    if (element) {
      return element
    }
  }
  return null
}

// Extract trimmed text content from the first matching selector with non-empty text
function getTextContent(selectors: string[]): string {
  for (const selector of selectors) {
    const element = document.querySelector(selector)
    const text = element?.textContent?.trim()
    if (text) {
      return text
    }
  }
  return ''
}

// Extract work categories from the first matching container
function extractWorkCategories(selectors: string[]): string[] {
  const container = queryFirstElement(selectors)
  if (!container) return []

  return Array.from(container.querySelectorAll('u'))
    .map((el) => el.textContent?.trim() || '')
    .filter((text) => text)
}

// Extract requirements from the first matching container
function extractRequirements(selectors: string[]): Record<string, string> {
  const container = queryFirstElement(selectors)
  if (!container) return {}

  const reqs: Record<string, string> = {}
  const rows = container.querySelectorAll('.list-row.row')

  rows.forEach((row) => {
    const head = row.querySelector('.list-row__head h3')
    const data = row.querySelector('.list-row__data .t3')
    if (head && data) {
      const key = head.textContent?.trim() || ''
      const value = data.textContent?.trim() || ''
      if (key) {
        reqs[key] = value
      }
    }
  })

  // Extract "其他條件" separately as it has a different structure
  const otherReqs = container.querySelector(
    '.job-requirement.col.opened .job-requirement-table__data p',
  )
  if (otherReqs) {
    reqs['其他條件'] = otherReqs.textContent?.trim() || ''
  }

  return reqs
}

function getSelectors(): Selectors {
  if (window.innerWidth < 1024) {
    return {
      jobTitle: [
        '.jobmobile-header h1',
        '#app > div > div.mobile > div.jobmobile-header.mb-3 > div.bg-white.p-4 > h1',
        'main h1',
        'h1',
      ],
      pay: [
        '#app > div > div.mobile > div.jobmobile-header.mb-3 > div.bg-white.p-4 > div > div.col.flex-1.text-primary.h3 > span.align-baseline',
        '.jobmobile-header .text-primary',
      ],
      addr: [
        '#app > div > div.mobile > div:nth-child(4) > div:nth-child(1) > div > div:nth-child(3) > div.col.p-0.list-row__data > div > div > span:nth-child(1)',
        '.job-address span',
        '.job-address',
      ],
      workCata: [
        '#app > div > div.mobile > div:nth-child(4) > div:nth-child(1) > div > div:nth-child(1) > div.col.p-0.list-row__data > div > div',
        '.category-item',
      ],
      workType: [
        '#app > div > div.mobile > div:nth-child(4) > div:nth-child(1) > div > div:nth-child(2) > div.col.p-0.list-row__data > div',
      ],
      jd: [
        '#app > div > div.mobile > div:nth-child(4) > div:nth-child(2) > div.job-description-table.row > div.job-description.col-12 > p',
        '.job-description__content',
      ],
      reqs: [
        '.dialog.container-fluid.bg-white.rounded.dialog-mobile.py-4.mb-3.job-requirement',
        '.job-requirement',
      ],
    }
  }

  return {
    jobTitle: ['.job-header__title h1', '.job-header h1', 'main h1', 'h1'],
    pay: ['.list-row__data .t3.mb-0 .text-primary.font-weight-bold', '.job-description-table .text-primary'],
    addr: ['.job-address span', '.job-address', '[data-qa-id="jobAddress"]'],
    workCata: ['.category-item'],
    workType: ['.job-description-table > div:nth-child(4) > .list-row__data'],
    jd: ['.job-description__content', '.job-description p'],
    reqs: [
      '.dialog.container-fluid.bg-white.rounded.mb-4.pt-6.pb-6.job-requirement',
      '.job-requirement',
    ],
  }
}

function isPageHydrated(selectors: Selectors): boolean {
  return Boolean(getTextContent(selectors.jobTitle) && getTextContent(selectors.addr))
}

function waitForHydration(selectors: Selectors, timeoutMs: number = HYDRATION_TIMEOUT_MS): Promise<void> {
  if (isPageHydrated(selectors)) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    const target = document.body || document.documentElement
    if (!target) {
      resolve()
      return
    }

    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      observer.disconnect()
      window.clearTimeout(timer)
      resolve()
    }

    const observer = new MutationObserver(() => {
      if (isPageHydrated(selectors)) {
        finish()
      }
    })

    observer.observe(target, {
      childList: true,
      subtree: true,
    })

    const timer = window.setTimeout(() => {
      finish()
    }, timeoutMs)
  })
}

function saveWorkDetail(workDetail: WorkDetail): Promise<void> {
  // Snapshot so later mutations of workDetail cannot alter an in-flight message.
  const snapshot = { ...workDetail }
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'saveData', workDetail: snapshot }, () => {
      if (!chrome.runtime.lastError) {
        chrome.runtime.sendMessage({ type: 'updateJob' }, () => {
          void chrome.runtime.lastError
        })
      }
      resolve()
    })
  })
}

async function runExtraction() {
  const selectors = getSelectors()
  await waitForHydration(selectors)

  const addr = getTextContent(selectors.addr)
  const workDetail: WorkDetail = {
    type: '104',
    urlPath: window.location.pathname,
    coords: null,
    geocodeStatus: addr ? 'pending' : 'error',
    geocodeError: addr ? null : 'Address not found on this job page.',
    jobTitle: getTextContent(selectors.jobTitle),
    pay: getTextContent(selectors.pay),
    addr,
    workType: getTextContent(selectors.workType),
    workCata: extractWorkCategories(selectors.workCata),
    jd: getTextContent(selectors.jd),
    reqs: extractRequirements(selectors.reqs),
  }

  const pendingSave = saveWorkDetail(workDetail)

  if (!addr) {
    return
  }

  chrome.runtime.sendMessage({ type: 'geocode', addr }, (response) => {
    if (chrome.runtime.lastError || !response) {
      workDetail.coords = null
      workDetail.geocodeStatus = 'error'
      workDetail.geocodeError =
        chrome.runtime.lastError?.message || 'No response from geocoding service.'
    } else if (response.coords) {
      workDetail.coords = response.coords
      workDetail.geocodeStatus = 'success'
      workDetail.geocodeError = null
    } else {
      workDetail.coords = null
      workDetail.geocodeStatus = 'error'
      workDetail.geocodeError = response.error || 'Unable to locate this address.'
    }

    // Save the final result only after the 'pending' save has completed,
    // so the stale pending state can never overwrite it.
    void pendingSave.then(() => saveWorkDetail(workDetail))
  })
}

void runExtraction()
