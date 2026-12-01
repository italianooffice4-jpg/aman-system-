<script setup>
import { ref, watch } from 'vue';
import { SHORTCUTS } from './core/shortcuts.js';
import { listCustomShortcuts, formatCombo, actionLabel } from './core/custom-shortcuts.js';
const props = defineProps({ open: Boolean });
const emit = defineEmits(['close']);
const custom = ref([]);
watch(() => props.open, (o) => { if (o) custom.value = listCustomShortcuts(); });
</script>

<template>
  <div v-if="open" class="at-ov" @click.self="emit('close')">
    <div class="at-dlg" role="dialog" aria-label="اختصارات لوحة المفاتيح">
      <div class="at-dh"><h3>اختصارات لوحة المفاتيح</h3><button class="at-x" aria-label="إغلاق" @click="emit('close')">×</button></div>
      <div class="at-sc">
        <div v-for="(s, i) in SHORTCUTS" :key="i" class="at-sr">
          <span class="at-keys"><kbd v-for="(k, j) in s.keys" :key="j">{{ k }}</kbd></span>
          <span>{{ s.desc }}</span>
        </div>
      </div>
      <p class="at-note">الاختصارات لا تعمل أثناء الكتابة داخل حقل، وتعمل مع لوحة المفاتيح العربية.</p>
      <div v-if="custom.length" class="at-sc" style="margin-top:10px">
        <div v-for="(s, i) in custom" :key="i" class="at-sr">
          <span class="at-keys"><kbd>{{ formatCombo(s.combo) }}</kbd></span>
          <span>{{ actionLabel(s.action) }} (مخصص)</span>
        </div>
      </div>
    </div>
  </div>
</template>
