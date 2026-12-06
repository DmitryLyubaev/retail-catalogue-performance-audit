<script setup lang="ts">
import { CATEGORIES, type ProductItem } from '@rcpa/shared';

defineProps<{ items: ProductItem[]; loadedRequestId: string | null }>();
const categoryName = new Map(CATEGORIES.map((c) => [c.slug, c.name]));
const price = (cents: number) => `$${(cents / 100).toFixed(2)}`;
</script>

<template>
  <table :data-loaded-request-id="loadedRequestId ?? undefined">
    <thead>
      <tr><th>Name</th><th>Category</th><th class="num">Price</th><th>Availability</th></tr>
    </thead>
    <tbody>
      <tr v-for="item in items" :key="item.id" data-testid="product-row">
        <td>{{ item.name }}</td>
        <td data-testid="product-category">{{ categoryName.get(item.categorySlug) }}</td>
        <td class="num">{{ price(item.priceCents) }}</td>
        <td :class="item.inStock ? 'in' : 'out'">{{ item.inStock ? 'In stock' : 'Out of stock' }}</td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #d0d7de; }
th, td { text-align: left; padding: 0.45rem 0.75rem; border-bottom: 1px solid #eaeef2; }
th { font-size: 0.8rem; color: #57606a; background: #f6f8fa; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.in { color: #1a7f37; }
.out { color: #8c959f; }
</style>
