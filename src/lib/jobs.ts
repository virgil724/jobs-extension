import type { WorkDetail } from '@/contentScript/104'

export interface Coords {
  lat: number
  lng: number
}

export interface TabJobDetail extends WorkDetail {
  id?: string
}

export interface SavedJob extends WorkDetail {
  id: string
  savedAt: number
}

export interface JobListItem extends WorkDetail {
  id: string
  tabId?: number
  isOpen: boolean
  isSaved: boolean
  savedAt?: number
}

export type TabDataMap = Record<string, TabJobDetail>
export type SavedJobsMap = Record<string, SavedJob>
export type JobFilter = 'saved' | 'open'

export const DEFAULT_MAP_CENTER: Coords = {
  lat: 25.033,
  lng: 121.5654,
}

/**
 * Normalize a job pathname (e.g. "/job/abc123/?foo=1" -> "/job/abc123").
 */
export function normalizeUrlPath(urlPath: string): string {
  const trimmed = (urlPath || '').trim()
  if (!trimmed) {
    return '/'
  }

  let pathname = trimmed
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      pathname = new URL(trimmed).pathname
    } else {
      pathname = trimmed.split(/[?#]/)[0] || '/'
    }
  } catch {
    pathname = trimmed.split(/[?#]/)[0] || '/'
  }

  const withLeadingSlash = pathname.startsWith('/') ? pathname : `/${pathname}`
  const collapsed = withLeadingSlash.replace(/\/{2,}/g, '/')
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1)
  }
  return collapsed
}

/**
 * Derive a stable job ID from source type and normalized urlPath (e.g. "104:/job/abc123").
 */
export function createJobId(type: string, urlPath: string): string {
  const normalizedType = (type || '104').trim() || '104'
  return `${normalizedType}:${normalizeUrlPath(urlPath)}`
}

/**
 * Build the full posting URL for reopening a closed job.
 */
export function buildJobUrl(type: string, urlPath: string): string {
  const normalizedPath = normalizeUrlPath(urlPath)
  if ((type || '104') === '104') {
    return `https://www.104.com.tw${normalizedPath}`
  }
  return `https://www.104.com.tw${normalizedPath}`
}

/**
 * Guard helper to verify coordinates are valid finite numbers.
 */
export function hasValidCoords(
  coords: Coords | null | undefined,
): coords is Coords {
  return (
    coords !== null &&
    coords !== undefined &&
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng)
  )
}

/**
 * Extract a concise district/location label from a full Taiwanese address for the table column.
 */
export function extractShortLocation(addr: string): string {
  const trimmed = (addr || '').trim()
  if (!trimmed) {
    return '—'
  }

  // Match district/township (e.g. 台北市信義區... -> 信義區, 新竹市東區... -> 新竹東區)
  const cityDistrictMatch = trimmed.match(
    /^([\u4e00-\u9fff]{2,3}[市縣])([\u4e00-\u9fff]{1,4}[區鄉鎮市])/,
  )
  if (cityDistrictMatch) {
    const [, city, district] = cityDistrictMatch
    // Disambiguate single-character districts like 東區 / 西區 / 南區 / 北區 / 中區
    if (district.length <= 2) {
      return `${city.replace(/[市縣]$/, '')}${district}`
    }
    return district
  }

  const districtOnly = trimmed.match(/([\u4e00-\u9fff]{1,4}[區鄉鎮市])/)
  if (districtOnly) {
    return districtOnly[1]
  }

  return trimmed.length > 8 ? `${trimmed.slice(0, 8)}…` : trimmed
}

/**
 * Build a SavedJob record from incoming WorkDetail while preserving existing valid coords
 * if the refreshed payload failed to geocode.
 */
export function buildSavedJobRecord(
  workDetail: WorkDetail,
  existing?: SavedJob,
  now: number = Date.now(),
): SavedJob {
  const normalizedPath = normalizeUrlPath(workDetail.urlPath)
  const id = createJobId(workDetail.type, normalizedPath)
  const coords = hasValidCoords(workDetail.coords)
    ? workDetail.coords
    : existing && hasValidCoords(existing.coords)
      ? existing.coords
      : null

  return {
    ...(existing || {}),
    ...workDetail,
    id,
    urlPath: normalizedPath,
    coords,
    savedAt: now,
  }
}

/**
 * Compute deduplicated Saved Bookmarks and Open Tabs views from chrome.storage.local and session.
 */
export function mergeJobViews(
  savedJobs: SavedJobsMap = {},
  tabData: TabDataMap = {},
): {
  savedList: JobListItem[]
  openList: JobListItem[]
} {
  const openByJobId = new Map<string, { tabId: number; job: TabJobDetail }>()

  for (const [rawTabId, rawJob] of Object.entries(tabData)) {
    if (!rawJob) continue
    const tabId = Number.parseInt(rawTabId, 10)
    if (!Number.isFinite(tabId)) continue

    const normalizedPath = normalizeUrlPath(rawJob.urlPath)
    const id = rawJob.id || createJobId(rawJob.type, normalizedPath)
    const normalizedJob: TabJobDetail = {
      ...rawJob,
      id,
      urlPath: normalizedPath,
    }
    openByJobId.set(id, { tabId, job: normalizedJob })
  }

  const savedList: JobListItem[] = Object.entries(savedJobs)
    .filter(([, saved]) => Boolean(saved))
    .map(([key, saved]) => {
      const normalizedPath = normalizeUrlPath(saved.urlPath)
      const id = saved.id || key || createJobId(saved.type, normalizedPath)
      const openMatch = openByJobId.get(id)

      return {
        ...saved,
        id,
        urlPath: normalizedPath,
        coords: hasValidCoords(saved.coords) ? saved.coords : null,
        tabId: openMatch?.tabId,
        isOpen: Boolean(openMatch),
        isSaved: true,
        savedAt: saved.savedAt,
      }
    })
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))

  const openList: JobListItem[] = Array.from(openByJobId.entries()).map(
    ([id, { tabId, job }]) => {
      const savedMatch = savedJobs[id]
      const coords = hasValidCoords(job.coords)
        ? job.coords
        : savedMatch && hasValidCoords(savedMatch.coords)
          ? savedMatch.coords
          : null

      return {
        ...job,
        id,
        urlPath: normalizeUrlPath(job.urlPath),
        coords,
        tabId,
        isOpen: true,
        isSaved: Boolean(savedMatch),
        savedAt: savedMatch?.savedAt,
      }
    },
  )

  return { savedList, openList }
}

/**
 * Create a lightweight FIFO promise queue so storage read-modify-write operations
 * execute atomically without clobbering concurrent updates.
 */
export function createSerializedQueue() {
  let tail: Promise<unknown> = Promise.resolve()

  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = tail.then(task, task)
    tail = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }
}
