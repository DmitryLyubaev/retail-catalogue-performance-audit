<script setup lang="ts">
import type { CatalogueId } from '@rcpa/shared';

defineProps<{ catalogue: CatalogueId }>();
const emit = defineEmits<{ change: [catalogue: CatalogueId] }>();
const options: { id: CatalogueId; label: string }[] = [
  { id: 'large', label: 'Large · 30,000 products' },
  { id: 'small', label: 'Small · 1,500 products' },
];
</script>

<template>
  <div class="lab" role="radiogroup" aria-label="Lab catalogue">
    <span class="tag">Lab</span>
    <span>Catalogue:</span>
    <label v-for="o in options" :key="o.id">
      <input type="radio" name="catalogue" :value="o.id" :checked="catalogue === o.id" @change="emit('change', o.id)" />
      {{ o.label }}
    </label>
  </div>
</template>

<style scoped>
.lab {
  display: flex; gap: 1rem; align-items: center; padding: 0.4rem 1.5rem;
  background: repeating-linear-gradient(45deg, #fff8c5, #fff8c5 10px, #fff3a3 10px, #fff3a3 20px);
  border-bottom: 1px solid #d4a72c; font-size: 0.875rem;
}
.tag { font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #7d4e00; }
</style>
