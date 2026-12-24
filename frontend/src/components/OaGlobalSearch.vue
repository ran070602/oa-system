<script setup lang="ts">
/**
 * 顶栏全局搜索（`docs/api/global-search-v1.md`）。
 *
 * 交互：
 * - 在顶栏直接输入即搜（防抖 300ms），结果在下拉面板里预览最多 8 条；
 * - 回车或点「查看全部」进 `/search`（完整列表 + 分页 + 类型筛选）；
 * - Ctrl/⌘ + K 聚焦搜索框；Esc 或点击面板外收起；
 * - 点结果按类型跳到对应模块（员工→通讯录并选中、任务→协作任务并打开）。
 *
 * 契约边界：搜索不标记通知已读、不返回正文与联系方式，所以结果行只展示
 * `title` + `subtitle`，通知结果也不会显示正文。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SearchOutlined } from '@ant-design/icons-vue'
import { globalSearch } from '../api/search'
import { ApiError } from '../api/http'
import {
  SEARCH_DEBOUNCE_MS,
  SEARCH_PREVIEW_SIZE,
  isSearchable,
  normalizeQuery,
  resultKey,
  searchTarget,
  typeLabelOf,
} from '../utils/search'
import type { GlobalSearchHit } from '../types/search'

const router = useRouter()
const route = useRoute()

const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const keyword = ref('')
const hits = ref<GlobalSearchHit[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const open = ref(false)

let timer: ReturnType<typeof setTimeout> | null = null
/** 请求序号：只接受最新一次响应，避免慢响应盖掉后输入的结果 */
let seq = 0

const canSearch = () => isSearchable(keyword.value)

async function run(raw: string) {
  const q = normalizeQuery(raw)
  if (!q) {
    hits.value = []
    total.value = 0
    error.value = ''
    loading.value = false
    return
  }
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const result = await globalSearch({ q, page: 1, size: SEARCH_PREVIEW_SIZE })
    if (current !== seq) return
    hits.value = result.records
    total.value = result.total
  } catch (caught) {
    if (current !== seq) return
    error.value = caught instanceof ApiError ? caught.message : '搜索失败，请稍后重试'
    hits.value = []
    total.value = 0
  } finally {
    if (current === seq) loading.value = false
  }
}

function scheduleSearch() {
  open.value = true
  if (timer) clearTimeout(timer)
  if (!canSearch()) {
    seq += 1
    hits.value = []
    total.value = 0
    error.value = ''
    loading.value = false
    return
  }
  const value = keyword.value
  timer = setTimeout(() => void run(value), SEARCH_DEBOUNCE_MS)
}

function onFocus() {
  if (canSearch()) {
    open.value = true
    void run(keyword.value)
  }
}

function close() {
  open.value = false
}

function goResults() {
  const q = normalizeQuery(keyword.value)
  if (!q) return
  close()
  void router.push({ path: '/search', query: { q } })
}

function openHit(hit: GlobalSearchHit) {
  const target = searchTarget(hit)
  if (!target) return
  close()
  keyword.value = ''
  hits.value = []
  void router.push(target)
}

function retry() {
  void run(keyword.value)
}

function onDocumentMousedown(event: MouseEvent) {
  if (!open.value) return
  const target = event.target as Node | null
  if (target && rootRef.value?.contains(target)) return
  close()
}

/** Ctrl/⌘ + K 聚焦（顶栏一直显示这个提示，所以快捷键必须真的能用） */
function onHotkey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    inputRef.value?.focus()
    open.value = canSearch()
  }
}

onMounted(() => {
  document.addEventListener('mousedown', onDocumentMousedown)
  document.addEventListener('keydown', onHotkey)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentMousedown)
  document.removeEventListener('keydown', onHotkey)
  if (timer) clearTimeout(timer)
})

/** 跳转后收起；从搜索结果页返回时也不要残留上一次的面板 */
watch(
  () => route.fullPath,
  () => close(),
)
</script>

<template>
  <div ref="rootRef" class="oa-header__search" role="search">
    <SearchOutlined class="oa-header__search-icon" />
    <input
      ref="inputRef"
      v-model="keyword"
      class="oa-header__search-input"
      type="text"
      placeholder="搜索员工、任务、日程、通知"
      aria-label="全局搜索"
      @input="scheduleSearch"
      @focus="onFocus"
      @keydown.enter.prevent="goResults"
      @keydown.esc="close"
    >
    <span class="oa-header__search-kbd">Ctrl + K</span>

    <div v-if="open && canSearch()" class="oa-search-panel">
      <div v-if="loading" class="oa-search-panel__state"><a-spin size="small" /></div>

      <div v-else-if="error" class="oa-search-panel__state">
        <span class="oa-search-panel__error">{{ error }}</span>
        <a-button type="link" size="small" @click="retry">重试</a-button>
      </div>

      <div v-else-if="!hits.length" class="oa-search-panel__state oa-search-panel__empty">
        没有找到与「{{ normalizeQuery(keyword) }}」相关的结果
      </div>

      <template v-else>
        <button
          v-for="hit in hits"
          :key="resultKey(hit)"
          type="button"
          class="oa-search-hit"
          @click="openHit(hit)"
        >
          <span class="oa-search-hit__type">{{ typeLabelOf(hit.type) }}</span>
          <span class="oa-search-hit__main">
            <span class="oa-search-hit__title">{{ hit.title }}</span>
            <span v-if="hit.subtitle" class="oa-search-hit__subtitle">{{ hit.subtitle }}</span>
          </span>
        </button>

        <button type="button" class="oa-search-panel__more" @click="goResults">
          查看全部 {{ total }} 条结果 →
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* 位置与外框沿用原顶栏搜索框的观感；`:deep` 不涉及，浮层是本组件内的绝对定位元素 */
.oa-header__search {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  max-width: 420px;
  height: 34px;
  margin: 0 auto;
  padding: 0 12px;
  background: var(--oa-search-bg);
  border-radius: var(--oa-radius);
}

.oa-header__search-icon { color: var(--oa-text-tertiary); }

.oa-header__search-input {
  flex: 1;
  min-width: 0;
  font: inherit;
  font-size: 13px;
  color: var(--oa-text);
  background: transparent;
  border: 0;
  outline: none;
}

.oa-header__search-kbd {
  flex: none;
  font-size: 11px;
  color: var(--oa-text-tertiary);
  white-space: nowrap;
}

/* 结果面板：挂在搜索框下方；z-index 取与 antd 下拉同档（1050），保证盖住内容区 */
.oa-search-panel {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 1050;
  max-height: 420px;
  overflow: auto;
  padding: 6px;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius);
  box-shadow: var(--oa-popup-shadow);
}

.oa-search-panel__state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--oa-space-sm);
  padding: 14px 10px;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-search-panel__error { color: var(--oa-semantic-error); }

.oa-search-panel__empty {
  text-align: center;
  line-height: 1.6;
}

.oa-search-hit {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  font: inherit;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: var(--oa-radius-sm);
  cursor: pointer;
}

.oa-search-hit:hover { background: var(--oa-bg-muted); }

.oa-search-hit__type {
  flex: none;
  min-width: 34px;
  padding: 1px 6px;
  font-size: var(--oa-font-micro);
  line-height: 17px;
  text-align: center;
  color: var(--oa-primary);
  background: var(--oa-primary-soft);
  border-radius: var(--oa-radius-xs);
}

.oa-search-hit__main { min-width: 0; }

.oa-search-hit__title {
  display: block;
  overflow: hidden;
  font-size: var(--oa-font-small);
  color: var(--oa-text-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-search-hit__subtitle {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  font-size: var(--oa-font-micro);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-search-panel__more {
  width: 100%;
  padding: 8px 10px;
  font: inherit;
  font-size: var(--oa-font-caption);
  color: var(--oa-primary);
  text-align: center;
  background: transparent;
  border: none;
  border-top: 1px solid var(--oa-border-light);
  cursor: pointer;
}

.oa-search-panel__more:hover { background: var(--oa-bg-muted); }
</style>
