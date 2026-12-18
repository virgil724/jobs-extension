<template>
  <Table>
    <TableHeader>
      <TableRow>
        <TableHead>工作</TableHead>
        <TableHead>地點</TableHead>
        <TableHead>Remove</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow v-for="job in jobs" :key="job.tabId">
        <TableCell>
          <div class="font-medium">{{ job.jobTitle || 'Untitled Job' }}</div>
          <div v-if="job.addr" class="text-xs text-muted-foreground">
            {{ job.addr }}
          </div>
          <div
            v-if="isPending(job)"
            class="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground"
          >
            <Loader2 class="h-3 w-3 animate-spin" />
            <span>Locating address...</span>
            <Button
              variant="outline"
              size="xs"
              class="h-6 gap-1 px-2 text-xs text-foreground"
              @click="$emit('retry-geocode', job.tabId)"
            >
              <RotateCw class="h-3 w-3" />
              Retry
            </Button>
          </div>
          <div
            v-else-if="!job.coords"
            class="mt-1 flex flex-wrap items-center gap-2 text-xs text-destructive"
          >
            <span>{{ job.geocodeError || 'Unable to locate address.' }}</span>
            <Button
              variant="outline"
              size="xs"
              class="h-6 gap-1 px-2 text-xs text-foreground"
              @click="$emit('retry-geocode', job.tabId)"
            >
              <RotateCw class="h-3 w-3" />
              Retry
            </Button>
          </div>
        </TableCell>
        <TableCell>
          <Button
            :disabled="!job.coords"
            :title="job.coords ? 'Show on map' : 'Location unavailable'"
            size="icon"
            @click="job.coords && $emit('set-center', job.tabId, job.coords)"
          >
            <Locate />
          </Button>
        </TableCell>
        <TableCell>
          <Button size="icon" variant="ghost" title="Remove job" @click="removeJobById(job.tabId)">
            <Trash2 />
          </Button>
        </TableCell>
      </TableRow>
    </TableBody>
  </Table>
</template>

<script lang="ts" setup>
import { TableBody, Table, TableRow, TableCell, TableHead, TableHeader } from './ui/table'
import { Button } from './ui/button'
import { Trash2, Locate, RotateCw, Loader2 } from 'lucide-vue-next'
import type { NWorkDetail } from './Map.vue'
import type { Coords } from '@/lib/geocoding'

const jobs = defineModel<Array<NWorkDetail>>('jobs', { required: true })

defineEmits<{
  (e: 'set-center', tabId: number, coords: Coords): void
  (e: 'retry-geocode', tabId: number): void
}>()

function isPending(job: NWorkDetail): boolean {
  return job.geocodeStatus === 'pending' && !job.coords
}

function removeJobById(jobId: number) {
  jobs.value = jobs.value.filter((job) => job.tabId !== jobId)
  chrome.tabs.remove(jobId)
}
</script>

<style></style>
