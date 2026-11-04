<script setup lang="ts">
const paths = {
  clipboard: 'M8 5H5a1 1 0 0 0-1 1v15h16V6a1 1 0 0 0-1-1h-3 M9 3h6v4H9z M8 11h8 M8 15h6',
  document: 'M5 2.5h9l5 5V21H5z M14 3v5h5 M9 13h5 M9 17h6',
  done: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M7.5 12l3 3 6-6',
  calendar: 'M3 5h18v16H3z M3 10h18 M8 2v6 M16 2v6',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M3.5 21c0-4.8 3-7 8.5-7s8.5 2.2 8.5 7',
  organization: 'M9 2h6v5H9z M12 7v4 M5 16v-5h14v5 M2 16h6v5H2z M16 16h6v5h-6z',
  search: 'M17.5 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0z M16 16l5 5',
  back: 'M20 12H4 M11 5l-7 7 7 7',
}
defineProps<{ name: keyof typeof paths }>()
</script>
<template>
  <svg class="ui-icon" width="21" height="21" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true" focusable="false"><path :d="paths[name]"/></svg>
</template>
