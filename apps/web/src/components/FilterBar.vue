<script setup lang="ts">
import { CATEGORIES, type Availability } from '@rcpa/shared';

defineProps<{ category: string; availability: Availability }>();
const emit = defineEmits<{ change: [patch: { category?: string; availability?: Availability }] }>();
</script>

<template>
  <div class="filters">
    <label>
      Category
      <select :value="category" @change="emit('change', { category: ($event.target as HTMLSelectElement).value })">
        <option value="all">All categories</option>
        <option v-for="c in CATEGORIES" :key="c.slug" :value="c.slug">{{ c.name }}</option>
      </select>
    </label>
    <label>
      Availability
      <select
        :value="availability"
        @change="emit('change', { availability: ($event.target as HTMLSelectElement).value as Availability })"
      >
        <option value="all">All</option>
        <option value="in_stock">In stock</option>
        <option value="out_of_stock">Out of stock</option>
      </select>
    </label>
  </div>
</template>

<style scoped>
.filters { display: flex; gap: 1rem; padding: 1rem 0; }
label { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.8rem; color: #57606a; }
select { font: inherit; font-size: 0.95rem; padding: 0.35rem 0.5rem; min-width: 11rem; color: #1f2328; }
</style>
