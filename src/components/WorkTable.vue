<template>
  <div class="w-full overflow-x-auto">
    <Table class="w-full border-collapse text-left">
      <TableHeader>
        <TableRow class="hover:bg-transparent border-b border-border">
          <TableHead class="h-auto pb-2 px-0 pr-2 text-xs font-medium text-muted-foreground">
            工作
          </TableHead>
          <TableHead class="h-auto pb-2 px-2 text-xs font-medium text-muted-foreground whitespace-nowrap">
            地點
          </TableHead>
          <TableHead class="h-auto pb-2 px-0 pl-2 text-right text-xs font-medium text-muted-foreground whitespace-nowrap">
            操作
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody class="divide-y divide-border">
        <TableRow
          v-if="jobs.length === 0"
          class="hover:bg-transparent border-0"
        >
          <TableCell
            colspan="3"
            class="py-8 px-2 text-center text-xs text-muted-foreground"
          >
            {{
              mode === 'saved'
                ? '尚無已收藏的職缺，請切換至「已開啟分頁」點擊書籤圖示加入收藏。'
                : '目前沒有已開啟的 104 職缺分頁。'
            }}
          </TableCell>
        </TableRow>

        <TableRow
          v-for="job in jobs"
          :key="job.id"
          class="group hover:bg-muted/30 border-border"
        >
          <TableCell class="py-3 px-0 pr-2 align-top">
            <div class="text-[13px] font-medium text-foreground leading-snug break-words">
              {{ job.jobTitle || '未命名職缺' }}
            </div>
            <div class="text-[11px] text-muted-foreground mt-0.5 leading-4">
              {{ job.addr || '未提供地點' }} ·
              {{ job.isOpen ? '分頁開啟中' : '分頁已關閉' }}
            </div>
          </TableCell>

          <TableCell class="py-3 px-2 align-top whitespace-nowrap">
            <span class="text-[13px] text-muted-foreground">
              {{ extractShortLocation(job.addr) }}
            </span>
          </TableCell>

          <TableCell class="py-3 px-0 pl-2 align-top">
            <div class="flex items-center justify-end gap-1">
              <Button
                v-if="mode === 'open'"
                type="button"
                variant="outline"
                size="icon"
                class="h-8 w-8 rounded-lg transition-all duration-150 active:scale-[0.98]"
                :class="
                  job.isSaved
                    ? 'bg-primary text-primary-foreground border-primary hover:bg-primary/90 hover:text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                "
                :aria-label="job.isSaved ? '取消收藏' : '收藏職缺'"
                :title="job.isSaved ? '取消收藏' : '收藏職缺'"
                @click="emit('toggle-bookmark', job)"
              >
                <Bookmark
                  class="h-4 w-4"
                  :class="{ 'fill-current': job.isSaved }"
                />
              </Button>

              <Button
                type="button"
                variant="outline"
                size="icon"
                class="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground transition-all duration-150 active:scale-[0.98]"
                :aria-label="
                  job.isOpen ? '切換至 104 職缺分頁' : '開啟 104 職缺頁面'
                "
                :title="
                  job.isOpen ? '切換至 104 職缺分頁' : '開啟 104 職缺頁面'
                "
                @click="emit('open-job', job)"
              >
                <ExternalLink class="h-4 w-4" />
              </Button>

              <Button
                type="button"
                variant="outline"
                size="icon"
                class="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground transition-all duration-150 active:scale-[0.98]"
                :disabled="!hasValidCoords(job.coords)"
                :aria-label="
                  hasValidCoords(job.coords)
                    ? '在地圖上定位'
                    : '此職缺尚未取得座標'
                "
                :title="
                  hasValidCoords(job.coords)
                    ? '在地圖上定位'
                    : '此職缺尚未取得座標'
                "
                @click="emit('locate-job', job)"
              >
                <MapPin class="h-4 w-4" />
              </Button>

              <Button
                v-if="mode === 'saved'"
                type="button"
                variant="outline"
                size="icon"
                class="h-8 w-8 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 transition-all duration-150 active:scale-[0.98]"
                aria-label="移除書籤"
                title="移除書籤"
                @click="emit('remove-bookmark', job.id)"
              >
                <Trash2 class="h-4 w-4" />
              </Button>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </div>
</template>

<script lang="ts" setup>
import {
  TableBody,
  Table,
  TableRow,
  TableCell,
  TableHead,
  TableHeader,
} from './ui/table'
import { Button } from './ui/button'
import { Bookmark, ExternalLink, MapPin, Trash2 } from 'lucide-vue-next'
import {
  extractShortLocation,
  hasValidCoords,
  type JobFilter,
  type JobListItem,
} from '@/lib/jobs'

defineProps<{
  jobs: JobListItem[]
  mode: JobFilter
}>()

const emit = defineEmits<{
  (e: 'open-job', job: JobListItem): void
  (e: 'locate-job', job: JobListItem): void
  (e: 'toggle-bookmark', job: JobListItem): void
  (e: 'remove-bookmark', jobId: string): void
}>()
</script>

<style></style>