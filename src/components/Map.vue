<script setup lang="ts">
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// https://cescobaz.com/2023/06/14/setup-leaflet-with-svelte-and-vite/
import markerIconUrl from 'leaflet/dist/images/marker-icon.png'
import markerIconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png'

import { onMounted, onUnmounted, watch, computed } from 'vue'
import {
  DEFAULT_MAP_CENTER,
  hasValidCoords,
  type Coords,
  type JobListItem,
} from '@/lib/jobs'

export type NWorkDetail = JobListItem

const props = defineProps<{
  jobs: JobListItem[]
  center?: Coords
}>()

const emit = defineEmits<{
  (e: 'open-job', job: JobListItem): void
}>()

const computeCenter = computed<Coords>(() => {
  if (hasValidCoords(props.center)) {
    return props.center
  }

  const jobsWithCoords = props.jobs.filter((job) => hasValidCoords(job.coords))
  if (jobsWithCoords.length === 0) {
    return DEFAULT_MAP_CENTER
  }

  const sumLat = jobsWithCoords.reduce(
    (sum, job) => sum + (job.coords as Coords).lat,
    0,
  )
  const sumLng = jobsWithCoords.reduce(
    (sum, job) => sum + (job.coords as Coords).lng,
    0,
  )

  return {
    lat: sumLat / jobsWithCoords.length,
    lng: sumLng / jobsWithCoords.length,
  }
})

let map: L.Map | null = null
const markersMap = new Map<string, L.Marker>()

function buildPopupContent(job: JobListItem): HTMLElement {
  const container = L.DomUtil.create('div')
  container.style.minWidth = '160px'

  const titleEl = document.createElement('div')
  titleEl.style.fontWeight = '600'
  titleEl.style.marginBottom = '4px'
  titleEl.textContent = job.jobTitle || '未命名職缺'
  container.appendChild(titleEl)

  if (job.addr) {
    const addrEl = document.createElement('div')
    addrEl.style.fontSize = '12px'
    addrEl.style.color = '#475569'
    addrEl.style.marginBottom = '4px'
    addrEl.textContent = job.addr
    container.appendChild(addrEl)
  }

  const statusEl = document.createElement('div')
  statusEl.style.fontSize = '11px'
  statusEl.style.color = '#64748b'
  statusEl.style.marginBottom = '8px'
  statusEl.textContent = job.isOpen ? '分頁開啟中' : '分頁已關閉'
  container.appendChild(statusEl)

  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = job.isOpen ? '切換至 104 分頁' : '開啟 104 職缺頁面'
  button.style.padding = '4px 10px'
  button.style.fontSize = '12px'
  button.style.borderRadius = '6px'
  button.style.border = '1px solid #cbd5e1'
  button.style.background = '#0f172a'
  button.style.color = '#ffffff'
  button.style.cursor = 'pointer'

  L.DomEvent.on(button, 'click', (event) => {
    L.DomEvent.stop(event)
    emit('open-job', job)
  })

  container.appendChild(button)
  return container
}

function createMarker(job: JobListItem): L.Marker | null {
  if (!map || !hasValidCoords(job.coords)) {
    return null
  }

  const marker = L.marker([job.coords.lat, job.coords.lng]).addTo(map)
  marker.bindPopup(buildPopupContent(job))
  return marker
}

function syncMarkers(newJobs: JobListItem[]) {
  if (!map) return

  const nextJobMap = new Map<string, JobListItem>()
  for (const job of newJobs) {
    nextJobMap.set(job.id, job)
  }

  // Remove markers for jobs no longer present or missing valid coords
  for (const [jobId, marker] of markersMap.entries()) {
    const matchingJob = nextJobMap.get(jobId)
    if (!matchingJob || !hasValidCoords(matchingJob.coords)) {
      map.removeLayer(marker)
      markersMap.delete(jobId)
    }
  }

  // Add or update markers for jobs with valid coords
  for (const job of newJobs) {
    if (!hasValidCoords(job.coords)) continue

    const existing = markersMap.get(job.id)
    if (existing) {
      const currentLatLng = existing.getLatLng()
      if (
        currentLatLng.lat !== job.coords.lat ||
        currentLatLng.lng !== job.coords.lng
      ) {
        existing.setLatLng([job.coords.lat, job.coords.lng])
      }
      existing.setPopupContent(buildPopupContent(job))
    } else {
      const marker = createMarker(job)
      if (marker) {
        markersMap.set(job.id, marker)
      }
    }
  }
}

onMounted(() => {
  const initialCenter = computeCenter.value

  L.Icon.Default.prototype.options.iconUrl = markerIconUrl
  L.Icon.Default.prototype.options.iconRetinaUrl = markerIconRetinaUrl
  L.Icon.Default.prototype.options.shadowUrl = markerShadowUrl
  L.Icon.Default.imagePath = '' // necessary to avoid Leaflet adds some prefix to image path.

  map = L.map('map').setView([initialCenter.lat, initialCenter.lng], 13)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '© OpenStreetMap',
  }).addTo(map)

  setTimeout(() => map?.invalidateSize(), 100)

  syncMarkers(props.jobs)

  watch(
    () => props.jobs,
    (newJobs) => {
      syncMarkers(newJobs)
    },
    { deep: true },
  )

  watch(
    () => props.center,
    (newCenter) => {
      if (map && hasValidCoords(newCenter)) {
        map.setView([newCenter.lat, newCenter.lng], 15)
      }
    },
  )
})

onUnmounted(() => {
  markersMap.clear()
  if (map) {
    map.remove()
    map = null
  }
})
</script>

<template>
  <div id="map"></div>
</template>

<style scoped>
#map {
  width: 100%;
  height: 100%;
  border-radius: 0.5rem;
}
</style>
