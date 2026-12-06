<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import type { ProductPage, ProductQuery } from '@rcpa/shared';
import { fetchProducts } from './api';
import { queryFromSearch, searchFromQuery } from './urlState';
import LabBar from './components/LabBar.vue';
import FilterBar from './components/FilterBar.vue';
import ProductTable from './components/ProductTable.vue';
import Pager from './components/Pager.vue';

const query = ref<ProductQuery>(queryFromSearch(location.search));
const result = ref<ProductPage | null>(null);
const loadedRequestId = ref<string | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
let controller: AbortController | null = null;

async function load(): Promise<void> {
  controller?.abort(); // a newer selection always wins
  const current = new AbortController();
  controller = current;
  loading.value = true;
  error.value = null;
  try {
    const { page, requestId } = await fetchProducts(query.value, current.signal);
    if (current !== controller) return;
    result.value = page;
    loadedRequestId.value = requestId;
    await nextTick();
    performance.mark('results-rendered', { detail: { requestId } });
  } catch (err) {
    if (current.signal.aborted) return;
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    if (current === controller) loading.value = false;
  }
}

/** Applies a change; anything other than the page itself resets to page 1. */
function change(patch: Partial<ProductQuery>): void {
  const next = { ...query.value, ...patch };
  if (!('page' in patch)) next.page = 1;
  query.value = next;
  history.pushState(null, '', searchFromQuery(next));
  void load();
}

function onPopState(): void {
  query.value = queryFromSearch(location.search);
  void load();
}

onMounted(() => {
  window.addEventListener('popstate', onPopState);
  void load();
});
onBeforeUnmount(() => window.removeEventListener('popstate', onPopState));
</script>

<template>
  <LabBar :catalogue="query.catalogue" @change="(catalogue) => change({ catalogue })" />
  <main>
    <header class="toolbar">
      <FilterBar
        :category="query.category"
        :availability="query.availability"
        @change="change"
      />
      <p v-if="result" class="count" data-testid="results-count">{{ result.total.toLocaleString('en-AU') }} results</p>
    </header>

    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <template v-if="result">
      <ProductTable
        v-if="result.items.length"
        :items="result.items"
        :loaded-request-id="loadedRequestId"
        :class="{ stale: loading }"
      />
      <p v-else-if="result.total === 0" class="empty">No products match these filters.</p>
      <p v-else class="empty" data-testid="empty-page">
        No products on this page.
        <a href="#" @click.prevent="change({ page: 1 })">Go to page 1</a>
      </p>
      <Pager
        v-if="result.items.length"
        :page="result.page"
        :total-pages="result.totalPages"
        @change="(page) => change({ page })"
      />
    </template>
    <p v-else-if="loading" class="empty">Loading…</p>
  </main>
</template>

<style>
:root {
  font-family: system-ui, sans-serif;
  color: #1f2328;
  background: #fafafa;
}
body { margin: 0; }
main { max-width: 960px; margin: 0 auto; padding: 1rem 1.5rem 3rem; }
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.count { color: #57606a; margin: 0; }
.empty { padding: 2rem 0; color: #57606a; }
.error { color: #b42318; }
.stale { opacity: 0.6; }
</style>
