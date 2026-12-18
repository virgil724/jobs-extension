import { describe, expect, it, vi } from 'vitest'
import {
  createRateLimitedQueue,
  geocodeWithGoogle,
  geocodeWithNominatim,
  resolveAddress,
  simplifyAddress,
  type Coords,
} from './geocoding'

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

const noWaitQueue = createRateLimitedQueue(0)

describe('simplifyAddress', () => {
  it('strips floors, rooms and parentheticals', () => {
    expect(simplifyAddress('台北市信義區市府路45號12樓(近市政府站)')).toBe('台北市信義區市府路45號')
    expect(simplifyAddress('台北市中正區忠孝西路一段1號3樓之2')).toBe('台北市中正區忠孝西路一段1號')
  })

  it('leaves a plain address unchanged', () => {
    expect(simplifyAddress('台北市信義區市府路45號')).toBe('台北市信義區市府路45號')
  })
})

describe('createRateLimitedQueue', () => {
  it('spaces task starts by the minimum interval and survives rejections', async () => {
    let now = 100
    const sleeps: number[] = []
    const queue = createRateLimitedQueue(
      1000,
      () => now,
      async (ms) => {
        sleeps.push(ms)
        now += ms
      },
    )
    const starts: number[] = []
    const task = async () => {
      starts.push(now)
    }
    const p1 = queue.enqueue(task)
    const p2 = queue.enqueue(async () => {
      starts.push(now)
      throw new Error('boom')
    })
    const p3 = queue.enqueue(task)
    await p1
    await expect(p2).rejects.toThrow('boom')
    await p3
    expect(starts).toEqual([100, 1100, 2100])
    expect(sleeps).toEqual([1000, 1000])
  })
})

describe('geocodeWithNominatim', () => {
  it('retries with a simplified address after an exact miss', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse([{ lat: '25.03', lon: '121.56' }]))
    const result = await geocodeWithNominatim(
      '台北市信義區市府路45號12樓',
      fetchFn as unknown as typeof fetch,
      noWaitQueue,
    )
    expect(result.coords).toEqual({ lat: 25.03, lng: 121.56 })
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(decodeURIComponent(fetchFn.mock.calls[1][0])).toContain('市府路45號')
    expect(decodeURIComponent(fetchFn.mock.calls[1][0])).not.toContain('12樓')
  })

  it('does not retry on HTTP errors and reports them', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse({}, 429))
    const result = await geocodeWithNominatim(
      '台北市信義區市府路45號12樓',
      fetchFn as unknown as typeof fetch,
      noWaitQueue,
    )
    expect(result.error).toMatch(/rate limit/i)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('returns an error when nothing matches', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse([]))
    const result = await geocodeWithNominatim('nowhere', fetchFn as unknown as typeof fetch, noWaitQueue)
    expect(result.coords).toBeUndefined()
    expect(result.error).toBeTruthy()
  })
})

describe('geocodeWithGoogle', () => {
  it('parses an OK response', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      jsonResponse({ status: 'OK', results: [{ geometry: { location: { lat: 1, lng: 2 } } }] }),
    )
    const result = await geocodeWithGoogle('addr', 'KEY', fetchFn as unknown as typeof fetch)
    expect(result.coords).toEqual({ lat: 1, lng: 2 })
    expect(fetchFn.mock.calls[0][0]).toContain('key=KEY')
  })

  it('reports API-level errors', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(jsonResponse({ status: 'REQUEST_DENIED', error_message: 'bad key' }))
    const result = await geocodeWithGoogle('addr', 'KEY', fetchFn as unknown as typeof fetch)
    expect(result.error).toContain('bad key')
  })
})

describe('resolveAddress', () => {
  function makeDeps(initial: Record<string, Coords>, key: string, fetchFn: unknown) {
    let cache = initial
    return {
      deps: {
        getCache: async () => cache,
        setCache: async (c: Record<string, Coords>) => {
          cache = c
        },
        getGoogleApiKey: async () => key,
        fetchFn: fetchFn as typeof fetch,
        queue: noWaitQueue,
      },
      getCache: () => cache,
    }
  }

  it('returns cache hits without fetching', async () => {
    const fetchFn = vi.fn()
    const { deps } = makeDeps({ 'a b': { lat: 1, lng: 2 } }, '', fetchFn)
    const result = await resolveAddress(' a b ', deps)
    expect(result).toEqual({ coords: { lat: 1, lng: 2 }, provider: 'cache' })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('uses Nominatim without a key and caches the result', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse([{ lat: '3', lon: '4' }]))
    const { deps, getCache } = makeDeps({}, '', fetchFn)
    const result = await resolveAddress('addr', deps)
    expect(result.provider).toBe('nominatim')
    expect(fetchFn.mock.calls[0][0]).toContain('nominatim.openstreetmap.org')
    expect(getCache()).toEqual({ addr: { lat: 3, lng: 4 } })
  })

  it('routes to Google when an API key is configured', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      jsonResponse({ status: 'OK', results: [{ geometry: { location: { lat: 5, lng: 6 } } }] }),
    )
    const { deps } = makeDeps({}, ' KEY ', fetchFn)
    const result = await resolveAddress('addr', deps)
    expect(result.provider).toBe('google')
    expect(fetchFn.mock.calls[0][0]).toContain('maps.googleapis.com')
  })

  it('does not cache failures', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse([]))
    const { deps, getCache } = makeDeps({}, '', fetchFn)
    const result = await resolveAddress('addr', deps)
    expect(result.error).toBeTruthy()
    expect(getCache()).toEqual({})
  })
})
