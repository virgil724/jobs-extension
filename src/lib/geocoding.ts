export interface Coords {
  lat: number
  lng: number
}

export type GeocodeStatus = 'pending' | 'success' | 'error'

export type GeocodeProvider = 'cache' | 'nominatim' | 'google'

export type GeocodeResponse =
  | { coords: Coords; provider: GeocodeProvider; error?: undefined }
  | { coords?: undefined; provider?: GeocodeProvider; error: string }

export const ADDRESS_CACHE_STORAGE_KEY = 'addressCache'
export const GOOGLE_MAPS_API_KEY_STORAGE_KEY = 'googleMapsApiKey'

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'
const GOOGLE_GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json'
const NOMINATIM_USER_AGENT = 'jobs-extension/0.0.0 (104.com.tw job mapper)'
const NOMINATIM_MIN_INTERVAL_MS = 1000

/**
 * Strips parenthetical notes and floor/room/suite/unit/building suffixes
 * so Nominatim can match street-level addresses when exact lookup fails.
 */
export function simplifyAddress(addr: string): string {
  return (
    addr
      // Remove parenthetical remarks like (近市政府站) or （A棟）
      .replace(/[（(][^）)]*[）)]/g, ' ')
      // Remove Chinese/Taiwanese building, basement, floor, and room suffixes
      .replace(/地下\d+樓(?:之\d+)?/g, ' ')
      .replace(/[A-Za-z0-9]+棟/g, ' ')
      .replace(/\d+樓(?:之\d+)?/g, ' ')
      .replace(/\b[BＢ]\d+\b/gi, ' ')
      .replace(/\d+\s*[Ff](?:-\d+)?\b/g, ' ')
      .replace(/之\d+(?:室)?/g, ' ')
      .replace(/\d+室/g, ' ')
      .replace(/附\d+/g, ' ')
      // Remove English floor/room/suite/unit/apartment/building suffixes
      .replace(
        /\b(?:floor|fl\.?|room|rm\.?|suite|ste\.?|unit|apt\.?|bldg\.?|building)\s*[A-Za-z0-9-]+\b/gi,
        ' ',
      )
      // Clean up dangling commas and normalize whitespace
      .replace(/,\s*,+/g, ',')
      .replace(/^\s*,\s*|\s*,\s*$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

export interface RateLimitedQueue {
  enqueue<T>(task: () => Promise<T>): Promise<T>
}

export function createRateLimitedQueue(
  minIntervalMs: number = NOMINATIM_MIN_INTERVAL_MS,
  nowFn: () => number = () => Date.now(),
  sleepFn: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): RateLimitedQueue {
  let tail: Promise<unknown> = Promise.resolve()
  let lastRequestStart = 0

  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      const run = tail.then(async () => {
        if (lastRequestStart > 0) {
          const elapsed = nowFn() - lastRequestStart
          const waitMs = minIntervalMs - elapsed
          if (waitMs > 0) {
            await sleepFn(waitMs)
          }
        }
        lastRequestStart = nowFn()
        return task()
      })
      // Ensure queue continues even if a task rejects
      tail = run.catch(() => undefined)
      return run
    },
  }
}

export const defaultNominatimQueue = createRateLimitedQueue(NOMINATIM_MIN_INTERVAL_MS)

async function queryNominatimOnce(
  query: string,
  fetchFn: typeof fetch,
  queue: RateLimitedQueue,
): Promise<{ coords?: Coords; error?: string }> {
  return queue.enqueue(async () => {
    const url = `${NOMINATIM_SEARCH_URL}?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`
    let response: Response
    try {
      response = await fetchFn(url, {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
          'User-Agent': NOMINATIM_USER_AGENT,
        },
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Network error'
      return { error: `Unable to reach geocoding service (${message}).` }
    }

    if (response.status === 429) {
      return { error: 'Geocoding rate limit reached. Please retry in a moment.' }
    }
    if (!response.ok) {
      return { error: `Geocoding service returned HTTP ${response.status}.` }
    }

    let data: unknown
    try {
      data = await response.json()
    } catch {
      return { error: 'Received an invalid response from the geocoding service.' }
    }

    if (Array.isArray(data) && data.length > 0) {
      const first = data[0] as { lat?: string | number; lon?: string | number }
      const lat = Number(first.lat)
      const lng = Number(first.lon)
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { coords: { lat, lng } }
      }
    }

    return {}
  })
}

export async function geocodeWithNominatim(
  addr: string,
  fetchFn: typeof fetch = fetch,
  queue: RateLimitedQueue = defaultNominatimQueue,
): Promise<GeocodeResponse> {
  const trimmed = addr.trim()
  if (!trimmed) {
    return { error: 'No address found on this job page.', provider: 'nominatim' }
  }

  const exactResult = await queryNominatimOnce(trimmed, fetchFn, queue)
  if (exactResult.coords) {
    return { coords: exactResult.coords, provider: 'nominatim' }
  }
  if (exactResult.error) {
    return { error: exactResult.error, provider: 'nominatim' }
  }

  const simplified = simplifyAddress(trimmed)
  if (simplified && simplified !== trimmed) {
    const fallbackResult = await queryNominatimOnce(simplified, fetchFn, queue)
    if (fallbackResult.coords) {
      return { coords: fallbackResult.coords, provider: 'nominatim' }
    }
    if (fallbackResult.error) {
      return { error: fallbackResult.error, provider: 'nominatim' }
    }
  }

  return {
    error: 'Address could not be matched on OpenStreetMap.',
    provider: 'nominatim',
  }
}

export async function geocodeWithGoogle(
  addr: string,
  apiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<GeocodeResponse> {
  const trimmed = addr.trim()
  if (!trimmed) {
    return { error: 'No address found on this job page.', provider: 'google' }
  }

  const url = `${GOOGLE_GEOCODE_URL}?address=${encodeURIComponent(trimmed)}&key=${encodeURIComponent(apiKey)}`
  let response: Response
  try {
    response = await fetchFn(url)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Network error'
    return {
      error: `Unable to reach Google Maps Geocoding (${message}).`,
      provider: 'google',
    }
  }

  if (!response.ok) {
    return {
      error: `Google Maps Geocoding returned HTTP ${response.status}.`,
      provider: 'google',
    }
  }

  let data: {
    status?: string
    error_message?: string
    results?: Array<{ geometry?: { location?: { lat?: number; lng?: number } } }>
  }
  try {
    data = await response.json()
  } catch {
    return {
      error: 'Received an invalid response from Google Maps Geocoding.',
      provider: 'google',
    }
  }

  if (data.status === 'OK') {
    const location = data.results?.[0]?.geometry?.location
    if (
      location &&
      typeof location.lat === 'number' &&
      typeof location.lng === 'number' &&
      Number.isFinite(location.lat) &&
      Number.isFinite(location.lng)
    ) {
      return {
        coords: { lat: location.lat, lng: location.lng },
        provider: 'google',
      }
    }
  }

  const detail = data.error_message || data.status || 'Unknown error'
  return {
    error: `Google Maps Geocoding failed (${detail}).`,
    provider: 'google',
  }
}

export interface ResolveAddressDeps {
  getCache: () => Promise<Record<string, Coords>>
  setCache: (cache: Record<string, Coords>) => Promise<void>
  getGoogleApiKey: () => Promise<string>
  fetchFn?: typeof fetch
  queue?: RateLimitedQueue
}

export async function resolveAddress(
  addr: string,
  deps: ResolveAddressDeps,
): Promise<GeocodeResponse> {
  const trimmed = (addr || '').trim()
  if (!trimmed) {
    return { error: 'No address found on this job page.' }
  }

  const addressCache = (await deps.getCache()) || {}
  const cached = addressCache[trimmed]
  if (
    cached &&
    typeof cached.lat === 'number' &&
    typeof cached.lng === 'number' &&
    Number.isFinite(cached.lat) &&
    Number.isFinite(cached.lng)
  ) {
    return { coords: cached, provider: 'cache' }
  }

  const googleApiKey = ((await deps.getGoogleApiKey()) || '').trim()
  const fetchFn = deps.fetchFn ?? fetch
  const result = googleApiKey
    ? await geocodeWithGoogle(trimmed, googleApiKey, fetchFn)
    : await geocodeWithNominatim(trimmed, fetchFn, deps.queue ?? defaultNominatimQueue)

  if (result.coords) {
    addressCache[trimmed] = result.coords
    await deps.setCache(addressCache)
  }

  return result
}
