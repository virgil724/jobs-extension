<script setup lang="ts">
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// https://cescobaz.com/2023/06/14/setup-leaflet-with-svelte-and-vite/
import markerIconUrl from 'leaflet/dist/images/marker-icon.png'
import markerIconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png'

import { onMounted, onUnmounted, watch, computed } from 'vue'
import type { WorkDetail } from '@/contentScript/104'
import type { Coords } from '@/lib/geocoding'

export interface NWorkDetail extends WorkDetail {
  tabId: number
  coords: Coords | null
}

const DEFAULT_CENTER: Coords = { lat: 25.033, lng: 121.5654 }
const DEFAULT_ZOOM = 13
const FOCUSED_ZOOM = 15

const jobs = defineModel<Array<NWorkDetail>>('jobs', { required: true })
const props = defineProps<{
  center?: Coords | null
}>()

function hasValidCoords(coords: Coords | null | undefined): coords is Coords {
  return (
    coords !== null &&
    coords !== undefined &&
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng)
  )
}

const computeCenter = computed<Coords>(() => {
  if (hasValidCoords(props.center)) {
    return props.center
  }

  const validJobs = jobs.value.filter((job) => hasValidCoords(job.coords))
  if (validJobs.length === 0) {
    return DEFAULT_CENTER
  }

  const sumLat = validJobs.reduce((sum, job) => sum + (job.coords as Coords).lat, 0)
  const sumLng = validJobs.reduce((sum, job) => sum + (job.coords as Coords).lng, 0)

  return {
    lat: sumLat / validJobs.length,
    lng: sumLng / validJobs.length,
  }
})

let map: L.Map | null = null
let invalidateTimer: number | null = null
const markers = new Map<number, L.Marker>()

function handlePopupButtonClick(jobId: number) {
  chrome.tabs.update(jobId, { active: true })
}

function buildPopupContent(job: NWorkDetail): HTMLElement {
  const popupContent = L.DomUtil.create('div')

  const titleEl = document.createElement('strong')
  titleEl.textContent = job.jobTitle || 'Untitled Job'
  popupContent.appendChild(titleEl)

  popupContent.appendChild(document.createElement('br'))

  const addrEl = document.createElement('span')
  addrEl.textContent = job.addr || ''
  popupContent.appendChild(addrEl)

  popupContent.appendChild(document.createElement('br'))

  const buttonEl = document.createElement('button')
  buttonEl.type = 'button'
  buttonEl.id = `popupButton_${job.tabId}`
  buttonEl.textContent = 'Select Job'
  buttonEl.style.marginTop = '4px'
  L.DomEvent.on(buttonEl, 'click', () => {
    handlePopupButtonClick(job.tabId)
  })
  popupContent.appendChild(buttonEl)

  return popupContent
}

function createMarker(job: NWorkDetail): L.Marker | null {
  if (!map || !hasValidCoords(job.coords)) {
    return null
  }

  const marker = L.marker([job.coords.lat, job.coords.lng]).addTo(map)
  marker.bindPopup(buildPopupContent(job))
  return marker
}

function syncMarkers(currentJobs: Array<NWorkDetail>) {
  if (!map) return

  const validTabIds = new Set<number>()
  currentJobs.forEach((job) => {
    if (hasValidCoords(job.coords)) {
      validTabIds.add(job.tabId)
    }
  })

  // Remove markers for deleted jobs or jobs whose coordinates became null
  for (const [tabId, marker] of markers.entries()) {
    if (!validTabIds.has(tabId)) {
      map.removeLayer(marker)
      markers.delete(tabId)
    }
  }

  // Add or update markers for jobs with valid coordinates
  currentJobs.forEach((job) => {
    if (!hasValidCoords(job.coords)) {
      return
    }

    const existing = markers.get(job.tabId)
    if (existing) {
      const existingLatLng = existing.getLatLng()
      if (existingLatLng.lat !== job.coords.lat || existingLatLng.lng !== job.coords.lng) {
        existing.setLatLng([job.coords.lat, job.coords.lng])
        existing.setPopupContent(buildPopupContent(job))
      }
      return
    }

    const marker = createMarker(job)
    if (marker) {
      markers.set(job.tabId, marker)
    }
  })
}

watch(
  () => props.center,
  (newCenter) => {
    if (map && hasValidCoords(newCenter)) {
      map.setView([newCenter.lat, newCenter.lng], Math.max(map.getZoom(), FOCUSED_ZOOM))
    }
  },
)

watch(
  jobs,
  (newJobs) => {
    syncMarkers(newJobs)
  },
  { deep: true },
)

onMounted(() => {
  const initialCenter = computeCenter.value
  const initialZoom = hasValidCoords(props.center) ? FOCUSED_ZOOM : DEFAULT_ZOOM

  map = L.map('map').setView([initialCenter.lat, initialCenter.lng], initialZoom)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '© OpenStreetMap',
  }).addTo(map)

  invalidateTimer = window.setTimeout(() => {
    map?.invalidateSize()
  }, 100)

  L.Icon.Default.prototype.options.iconUrl = markerIconUrl
  L.Icon.Default.prototype.options.iconRetinaUrl = markerIconRetinaUrl
  L.Icon.Default.prototype.options.shadowUrl = markerShadowUrl
  L.Icon.Default.imagePath = '' // necessary to avoid Leaflet adds some prefix to image path.

  syncMarkers(jobs.value)
})

onUnmounted(() => {
  if (invalidateTimer !== null) {
    window.clearTimeout(invalidateTimer)
    invalidateTimer = null
  }
  markers.clear()
  map?.remove()
  map = null
})
</script>

<template>
  <div id="map"></div>
</template>

<style scoped>
#map {
  width: 100%;
  height: 100%;
  border: 3px green solid;
}
</style>
