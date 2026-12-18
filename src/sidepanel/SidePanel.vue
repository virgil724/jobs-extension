<script setup lang="ts">
import '@/assets/index.css'
import { Tabs, TabsContent, TabsTrigger, TabsList } from '@/components/ui/tabs'
import { Card, CardContent, CardTitle, CardHeader } from '@/components/ui/card'

import { ref, onMounted, onUnmounted } from 'vue'
import Map, { type NWorkDetail } from '@/components/Map.vue'
import WorkTable from '@/components/WorkTable.vue'
import type { WorkDetail } from '@/contentScript/104'
import type { Coords } from '@/lib/geocoding'

const jobs = ref<Array<NWorkDetail>>([])
const tabs = ref('job-list')
const center = ref<Coords | null>(null)

interface DWorkDetail {
  [key: number]: WorkDetail
}

function convertToTabArray(tabData: DWorkDetail): Array<NWorkDetail> {
  return Object.entries(tabData).map(([tabId, data]) => ({
    ...data,
    tabId: parseInt(tabId, 10),
    coords: data.coords ?? null,
  }))
}

const updateJobs = () => {
  chrome.storage.session.get(['tabData'], (result) => {
    const tabData = (result.tabData as DWorkDetail) || {}
    jobs.value = convertToTabArray(tabData)
  })
}

const handleRuntimeMessage = (request: { type?: string }) => {
  if (request.type === 'updateJob') {
    updateJobs()
  }
}

onMounted(() => {
  updateJobs()
  chrome.runtime.onMessage.addListener(handleRuntimeMessage)
})

onUnmounted(() => {
  chrome.runtime.onMessage.removeListener(handleRuntimeMessage)
})

const setCenter = (tabId: number, coords: Coords | null): void => {
  if (!coords) {
    return
  }
  chrome.tabs.update(tabId, { active: true })
  // Create a fresh object so clicking locate always triggers Map's center watcher
  center.value = { lat: coords.lat, lng: coords.lng }
  tabs.value = 'map'
}

const retryGeocode = (tabId: number): void => {
  chrome.runtime.sendMessage({ type: 'retryGeocode', tabId }, () => {
    void chrome.runtime.lastError
    updateJobs()
  })
}
</script>

<template>
  <main>
    <Tabs default-value="job-list" v-model="tabs" class="w-[100%]">
      <TabsList class="grid w-full grid-cols-2">
        <TabsTrigger value="job-list">
          工作列表
        </TabsTrigger>
        <TabsTrigger value="map">
          地圖
        </TabsTrigger>
      </TabsList>

      <TabsContent value="map">
        <Card>
          <CardContent :style="{ height: '90vh', padding: '5px' }">
            <Map v-model:jobs="jobs" :center="center"></Map>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="job-list">
        <Card>
          <CardHeader>
            <CardTitle>工作列表</CardTitle>
          </CardHeader>
          <CardContent class="space-y-2">
            <WorkTable
              v-model:jobs="jobs"
              @set-center="setCenter"
              @retry-geocode="retryGeocode"
            ></WorkTable>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  </main>
</template>
