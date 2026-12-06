<script setup lang="ts">
defineProps<{ page: number; totalPages: number }>();
const emit = defineEmits<{ change: [page: number] }>();
</script>

<template>
  <nav class="pager" aria-label="Pages">
    <button :disabled="page <= 1" @click="emit('change', page - 1)">‹ Prev</button>
    <span data-testid="pager">Page {{ page }} of {{ totalPages.toLocaleString('en-AU') }}</span>
    <button :disabled="page >= totalPages" @click="emit('change', page + 1)">Next ›</button>
  </nav>
</template>

<style scoped>
.pager { display: flex; gap: 1rem; align-items: center; justify-content: center; padding: 1rem 0; }
button { font: inherit; padding: 0.3rem 0.75rem; }
</style>
