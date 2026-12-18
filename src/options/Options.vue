<script setup lang="ts">
import '@/assets/index.css'
import { ref, onMounted } from 'vue'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { GOOGLE_MAPS_API_KEY_STORAGE_KEY } from '@/lib/geocoding'

const apiKey = ref('')
const showKey = ref(false)
const saving = ref(false)
const statusMessage = ref('')
const statusTone = ref<'success' | 'info'>('info')

onMounted(() => {
  chrome.storage.sync.get([GOOGLE_MAPS_API_KEY_STORAGE_KEY], (result) => {
    const stored = result[GOOGLE_MAPS_API_KEY_STORAGE_KEY]
    apiKey.value = typeof stored === 'string' ? stored : ''
  })
})

function saveApiKey() {
  saving.value = true
  const trimmed = apiKey.value.trim()
  apiKey.value = trimmed

  chrome.storage.sync.set({ [GOOGLE_MAPS_API_KEY_STORAGE_KEY]: trimmed }, () => {
    saving.value = false
    statusTone.value = 'success'
    statusMessage.value = trimmed
      ? 'Saved. New uncached address lookups will use Google Maps Geocoding.'
      : 'API key cleared. Using keyless OpenStreetMap Nominatim by default.'
  })
}

function clearApiKey() {
  apiKey.value = ''
  saveApiKey()
}
</script>

<template>
  <main class="mx-auto max-w-xl p-6">
    <Card>
      <CardHeader>
        <CardTitle>Geocoding Settings</CardTitle>
        <p class="text-sm text-muted-foreground">
          By default, this extension uses keyless OpenStreetMap Nominatim (rate-limited to 1
          request/second) so job pins work out of the box with no setup.
        </p>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="space-y-2">
          <Label for="google-maps-api-key">Optional Google Maps Geocoding API Key</Label>
          <div class="flex gap-2">
            <Input
              id="google-maps-api-key"
              v-model="apiKey"
              :type="showKey ? 'text' : 'password'"
              placeholder="Leave blank to use OpenStreetMap Nominatim"
              autocomplete="off"
              @keyup.enter="saveApiKey"
            />
            <Button type="button" variant="outline" @click="showKey = !showKey">
              {{ showKey ? 'Hide' : 'Show' }}
            </Button>
          </div>
          <p class="text-xs text-muted-foreground">
            Provide a personal Google Maps Geocoding API key for higher precision on detailed
            Taiwanese street addresses. Stored locally in your Chrome sync storage.
          </p>
        </div>

        <div class="flex items-center gap-2">
          <Button type="button" :disabled="saving" @click="saveApiKey">
            {{ saving ? 'Saving...' : 'Save Settings' }}
          </Button>
          <Button
            v-if="apiKey"
            type="button"
            variant="outline"
            :disabled="saving"
            @click="clearApiKey"
          >
            Use Nominatim Default
          </Button>
        </div>

        <p
          v-if="statusMessage"
          role="status"
          :class="[
            'text-sm',
            statusTone === 'success' ? 'text-green-700 dark:text-green-400' : 'text-muted-foreground',
          ]"
        >
          {{ statusMessage }}
        </p>
      </CardContent>
    </Card>
  </main>
</template>
