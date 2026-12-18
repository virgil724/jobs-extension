import { describe, expect, it } from 'vitest'
import {
  buildJobUrl,
  buildSavedJobRecord,
  createJobId,
  createSerializedQueue,
  mergeJobViews,
  normalizeUrlPath,
  type SavedJob,
} from './jobs'
import type { WorkDetail } from '@/contentScript/104'

const wd = (over: Partial<WorkDetail> = {}): WorkDetail =>
  ({
    type: '104',
    urlPath: '/job/abc',
    jobTitle: 't',
    pay: 'p',
    addr: 'a',
    coords: { lat: 1, lng: 2 },
    ...over,
  }) as WorkDetail

describe('normalizeUrlPath / createJobId / buildJobUrl', () => {
  it('strips query, hash, trailing and duplicate slashes', () => {
    expect(normalizeUrlPath('/job/abc/?x=1#h')).toBe('/job/abc')
    expect(normalizeUrlPath('job//abc/')).toBe('/job/abc')
    expect(normalizeUrlPath('https://www.104.com.tw/job/abc?x=1')).toBe(
      '/job/abc',
    )
    expect(normalizeUrlPath('')).toBe('/')
  })
  it('produces stable ids', () => {
    expect(createJobId('104', '/job/abc/?a=1')).toBe('104:/job/abc')
    expect(createJobId('', '/job/abc')).toBe('104:/job/abc')
  })
  it('builds URLs', () => {
    expect(buildJobUrl('104', '/job/abc/')).toBe(
      'https://www.104.com.tw/job/abc',
    )
  })
})

describe('buildSavedJobRecord', () => {
  it('sets id, normalized path and savedAt', () => {
    const r = buildSavedJobRecord(wd({ urlPath: '/job/abc/?q' }), undefined, 5)
    expect(r).toMatchObject({
      id: '104:/job/abc',
      urlPath: '/job/abc',
      savedAt: 5,
    })
  })
  it('keeps existing coords when new coords are null', () => {
    const existing = buildSavedJobRecord(wd(), undefined, 1)
    const r = buildSavedJobRecord(wd({ coords: null }), existing, 2)
    expect(r.coords).toEqual({ lat: 1, lng: 2 })
  })
  it('uses null coords when none valid; new valid coords replace old', () => {
    expect(
      buildSavedJobRecord(wd({ coords: null }), undefined, 1).coords,
    ).toBeNull()
    const existing = buildSavedJobRecord(wd(), undefined, 1)
    expect(
      buildSavedJobRecord(wd({ coords: { lat: 9, lng: 8 } }), existing, 2)
        .coords,
    ).toEqual({ lat: 9, lng: 8 })
  })
  it('preserves savedAt when passed existing.savedAt', () => {
    const existing = buildSavedJobRecord(wd(), undefined, 1)
    expect(buildSavedJobRecord(wd(), existing, existing.savedAt).savedAt).toBe(
      1,
    )
  })
})

describe('mergeJobViews', () => {
  const saved = (path: string, savedAt: number) =>
    buildSavedJobRecord(wd({ urlPath: path }), undefined, savedAt) as SavedJob
  it('dedups open tabs on the same job and marks saved/open status', () => {
    const s = saved('/job/a', 10)
    const { savedList, openList } = mergeJobViews(
      { [s.id]: s },
      {
        '1': wd({ urlPath: '/job/a/' }),
        '2': wd({ urlPath: '/job/a?x=1' }),
        '3': wd({ urlPath: '/job/b' }),
      },
    )
    expect(openList).toHaveLength(2)
    expect(savedList[0]).toMatchObject({ isOpen: true, isSaved: true })
    expect(openList.find((j) => j.id === s.id)?.isSaved).toBe(true)
    expect(openList.find((j) => j.urlPath === '/job/b')?.isSaved).toBe(false)
  })
  it('sorts saved by savedAt desc and reports closed bookmarks', () => {
    const a = saved('/job/a', 1)
    const b = saved('/job/b', 2)
    const { savedList } = mergeJobViews({ [a.id]: a, [b.id]: b }, {})
    expect(savedList.map((j) => j.urlPath)).toEqual(['/job/b', '/job/a'])
    expect(savedList.every((j) => !j.isOpen && j.tabId === undefined)).toBe(
      true,
    )
  })
  it('falls back to saved coords for open tabs; ignores bad tab ids', () => {
    const s = saved('/job/a', 1)
    const { openList } = mergeJobViews(
      { [s.id]: s },
      {
        '1': wd({ urlPath: '/job/a', coords: null }),
        x: wd({ urlPath: '/job/z' }),
      },
    )
    expect(openList).toHaveLength(1)
    expect(openList[0].coords).toEqual({ lat: 1, lng: 2 })
  })
})

describe('createSerializedQueue', () => {
  it('runs tasks in order without overlap and survives failures', async () => {
    const enqueue = createSerializedQueue()
    const log: string[] = []
    let running = 0
    const task = (name: string, fail = false) => async () => {
      running++
      expect(running).toBe(1)
      log.push(`start ${name}`)
      await new Promise((r) => setTimeout(r, 5))
      log.push(`end ${name}`)
      running--
      if (fail) throw new Error(name)
      return name
    }
    const p1 = enqueue(task('a', true))
    const p2 = enqueue(task('b'))
    await expect(p1).rejects.toThrow('a')
    await expect(p2).resolves.toBe('b')
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b'])
  })
})
