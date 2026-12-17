<script setup lang="ts">
import '@/assets/index.css'
import { Tabs, TabsContent, TabsTrigger, TabsList } from '@/components/ui/tabs'
import { Card, CardContent, CardTitle, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Briefcase, Settings } from 'lucide-vue-next'

import { ref, computed, onMounted, onUnmounted } from 'vue'
import Map from '@/components/Map.vue'
import WorkTable from '@/components/WorkTable.vue'
import {
  buildJobUrl,
  buildSavedJobRecord,
  hasValidCoords,
  mergeJobViews,
  type Coords,
  type JobFilter,
  type JobListItem,
  type SavedJobsMap,
  type TabDataMap,
} from '@/lib/jobs'

const savedJobsMap = ref<SavedJobsMap>({})
const tabDataMap = ref<TabDataMap>({})
const tabs = ref('job-list')
const activeFilter = ref<JobFilter>('saved')
const center = ref<Coords | undefined>(undefined)

const mergedViews = computed(() =>
  mergeJobViews(savedJobsMap.value, tabDataMap.value),
)
const savedJobsList = computed(() => mergedViews.value.savedList)
const openTabsList = computed(() => mergedViews.value.openList)
const displayedJobs = computed(() =>
  activeFilter.value === 'saved' ? savedJobsList.value : openTabsList.value,
)

const loadJobs = () => {
  chrome.storage.local.get(['savedJobs'], (localResult) => {
    savedJobsMap.value = (localResult?.savedJobs as SavedJobsMap) || {}
  })
  chrome.storage.session.get(['tabData'], (sessionResult) => {
    tabDataMap.value = (sessionResult?.tabData as TabDataMap) || {}
  })
}

const handleRuntimeMessage = (request: { type?: string }) => {
  if (request?.type === 'updateJob') {
    loadJobs()
  }
}

const handleStorageChange = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
) => {
  if (areaName === 'local' && changes.savedJobs) {
    savedJobsMap.value = (changes.savedJobs.newValue as SavedJobsMap) || {}
  }
  if (areaName === 'session' && changes.tabData) {
    tabDataMap.value = (changes.tabData.newValue as TabDataMap) || {}
  }
}

onMounted(() => {
  loadJobs()
  chrome.runtime.onMessage.addListener(handleRuntimeMessage)
  chrome.storage.onChanged.addListener(handleStorageChange)
})

onUnmounted(() => {
  chrome.runtime.onMessage.removeListener(handleRuntimeMessage)
  chrome.storage.onChanged.removeListener(handleStorageChange)
})

const saveBookmark = (job: JobListItem) => {
  const workDetail = {
    type: job.type,
    coords: job.coords,
    urlPath: job.urlPath,
    jobTitle: job.jobTitle,
    pay: job.pay,
    addr: job.addr,
    workType: job.workType,
    workCata: job.workCata,
    jd: job.jd,
    reqs: job.reqs,
  }

  chrome.runtime.sendMessage({ type: 'saveBookmark', workDetail }, () => {
    if (chrome.runtime.lastError) {
      // Fallback if background worker is unavailable
      chrome.storage.local.get(['savedJobs'], (result) => {
        const nextSaved = { ...((result?.savedJobs as SavedJobsMap) || {}) }
        nextSaved[job.id] = buildSavedJobRecord(workDetail, nextSaved[job.id])
        chrome.storage.local.set({ savedJobs: nextSaved }, loadJobs)
      })
      return
    }
    loadJobs()
  })
}

const removeBookmark = (jobId: string) => {
  chrome.runtime.sendMessage({ type: 'removeBookmark', jobId }, () => {
    if (chrome.runtime.lastError) {
      // Fallback if background worker is unavailable
      chrome.storage.local.get(['savedJobs'], (result) => {
        const nextSaved = { ...((result?.savedJobs as SavedJobsMap) || {}) }
        delete nextSaved[jobId]
        chrome.storage.local.set({ savedJobs: nextSaved }, loadJobs)
      })
      return
    }
    loadJobs()
  })
}

const toggleBookmark = (job: JobListItem) => {
  if (job.isSaved) {
    removeBookmark(job.id)
  } else {
    saveBookmark(job)
  }
}

const openJob = (job: JobListItem) => {
  const url = buildJobUrl(job.type, job.urlPath)
  if (typeof job.tabId === 'number') {
    chrome.tabs.update(job.tabId, { active: true }, () => {
      if (chrome.runtime.lastError) {
        chrome.tabs.create({ url })
      }
    })
  } else {
    chrome.tabs.create({ url })
  }
}

const locateJob = (job: JobListItem) => {
  if (!hasValidCoords(job.coords)) {
    return
  }
  center.value = { lat: job.coords.lat, lng: job.coords.lng }
  tabs.value = 'map'
}

const openOptions = () => {
  if (chrome.runtime?.openOptionsPage) {
    chrome.runtime.openOptionsPage()
  }
}
</script>

<template>
  <div class="min-h-screen bg-background text-foreground flex flex-col">
    <header
      class="sticky top-0 z-20 flex items-center justify-between h-[52px] px-4 bg-background border-b border-border"
    >
      <div class="flex items-center gap-2 min-w-0">
        <Briefcase class="h-5 w-5 shrink-0 text-foreground" />
        <h1 class="text-base font-bold tracking-tight text-foreground truncate">
          104 職缺地圖與書籤
        </h1>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
        aria-label="設定"
        title="設定"
        @click="openOptions"
      >
        <Settings class="h-[18px] w-[18px]" />
      </Button>
    </header>

    <main class="flex-1 p-4 flex flex-col gap-4">
      <Tabs default-value="job-list" v-model="tabs" class="w-full">
        <TabsList
          class="grid w-full grid-cols-2 h-auto p-1 rounded-xl bg-muted/70 border border-border"
        >
          <TabsTrigger
            value="job-list"
            class="py-1.5 rounded-lg text-[13px] font-medium"
          >
            工作列表
          </TabsTrigger>
          <TabsTrigger
            value="map"
            class="py-1.5 rounded-lg text-[13px] font-medium"
          >
            地圖
          </TabsTrigger>
        </TabsList>

        <TabsContent value="map" class="mt-4">
          <Card class="rounded-xl border border-border shadow-none">
            <CardContent :style="{ height: 'calc(100vh - 140px)', padding: '6px' }">
              <Map
                :jobs="displayedJobs"
                :center="center"
                @open-job="openJob"
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="job-list" class="mt-4">
          <Card class="rounded-xl border border-border shadow-none">
            <CardHeader class="p-4 pb-3 space-y-3">
              <CardTitle class="text-base font-semibold text-foreground">
                工作列表
              </CardTitle>
              <div
                role="group"
                aria-label="職缺篩選"
                class="inline-flex self-start p-1 bg-muted/70 border border-border rounded-lg gap-1"
              >
                <button
                  type="button"
                  class="px-3 py-1 rounded-md text-xs font-medium transition-all duration-150"
                  :class="
                    activeFilter === 'saved'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="activeFilter === 'saved'"
                  @click="activeFilter = 'saved'"
                >
                  已收藏 ({{ savedJobsList.length }})
                </button>
                <button
                  type="button"
                  class="px-3 py-1 rounded-md text-xs font-medium transition-all duration-150"
                  :class="
                    activeFilter === 'open'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="activeFilter === 'open'"
                  @click="activeFilter = 'open'"
                >
                  已開啟分頁 ({{ openTabsList.length }})
                </button>
              </div>
            </CardHeader>
            <CardContent class="p-4 pt-0 space-y-3">
              <WorkTable
                :jobs="displayedJobs"
                :mode="activeFilter"
                @open-job="openJob"
                @locate-job="locateJob"
                @toggle-bookmark="toggleBookmark"
                @remove-bookmark="removeBookmark"
              />
              <p
                class="pt-3 border-t border-border text-[11px] leading-4 text-muted-foreground"
              >
                {{
                  activeFilter === 'saved'
                    ? '已收藏的職缺會在關閉分頁與重啟 Chrome 後保留。'
                    : '點擊書籤圖示即可將目前開啟的 104 職缺加入收藏。'
                }}
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </main>
  </div>
</template>
