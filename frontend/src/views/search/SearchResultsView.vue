<script setup lang="ts">
/**
 * 全局搜索结果页（`/search?q=&type=&page=`）。
 *
 * - **URL 是唯一状态源**：关键词、类型筛选、页码都在 query 上，刷新/前进后退/分享链接都能复现；
 * - 顶栏输入框负责发起搜索，本页也能改写关键词（回车提交）；
 * - 分页固定 20/页（契约上限 50，所以分页器不给 100 的选项，避免把 400 暴露给用户）；
 * - 类型筛选走契约的 `type` 参数（省略即全部）；
 * - 点击结果按类型跳对应模块 —— 与顶栏预览用的是同一套 `searchTarget`。
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Button as AButton,
  Empty as AEmpty,
  InputSearch as AInputSearch,
  Pagination as APagination,
  RadioButton as ARadioButton,
  RadioGroup as ARadioGroup,
  Result as AResult,
  Skeleton as ASkeleton,
  Spin as ASpin,
} from 'ant-design-vue'
import { globalSearch } from '../../api/search'
import { ApiError } from '../../api/http'
import { oaPaginationDefaults } from '../../theme'
import type { GlobalSearchHit, GlobalSearchType } from '../../types/search'
import {
  SEARCH_PAGE_SIZE,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPE_ORDER,
  isSearchable,
  normalizeQuery,
  resultKey,
  searchTarget,
  typeLabelOf,
  typeOfFilter,
} from '../../utils/search'

const route = useRoute()
const router = useRouter()

type FilterValue = GlobalSearchType | 'ALL'

function queryString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

const keyword = computed(() => normalizeQuery(queryString(route.query.q)))
/**
 * 输入框的本地草稿。
 * 不能把 `:value` 直接绑到 URL 派生的 `keyword`：用户打了新词但没回车时，
 * 点类型筛选/翻页会拿旧关键词发请求，界面就变成「框里显示 A、结果是 B」。
 * URL 变化（含后退/前进）时把草稿回填成 URL 的值。
 */
const keywordDraft = ref(keyword.value)
watch(keyword, (value) => {
  keywordDraft.value = value
})
/**
 * 类型筛选直接读写 URL（URL 是唯一状态源）。
 * **必须带 setter**：只读 computed 上挂 `v-model` 写不进去，点击会静默失效（已由 e2e 抓到）。
 */
const filter = computed<FilterValue>({
  get: () => {
    const raw = queryString(route.query.type)
    return SEARCH_TYPE_ORDER.includes(raw as GlobalSearchType) ? (raw as GlobalSearchType) : 'ALL'
  },
  set: (value) => pushState({ type: value, page: 1 }),
})
const page = computed(() => {
  const parsed = Number(queryString(route.query.page) || '1')
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1
})

const hits = ref<GlobalSearchHit[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')

/** 只接受最新一次响应，避免慢响应盖掉后发的搜索 */
let seq = 0

async function load() {
  if (!isSearchable(keyword.value)) {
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
    const result = await globalSearch({
      q: keyword.value,
      type: typeOfFilter(filter.value),
      page: page.value,
      size: SEARCH_PAGE_SIZE,
    })
    if (current !== seq) return
    /*
     * 页码越界（手改 URL、或结果集缩小后刷新）：正文会显示「没有找到…」而分页器还在，
     * 自相矛盾。夹到最后一页重查一次（pushState 改 URL 后会触发 watch 重新 load）。
     */
    const lastPage = Math.max(1, Math.ceil(result.total / SEARCH_PAGE_SIZE))
    if (result.records.length === 0 && result.total > 0 && page.value > lastPage) {
      pushState({ page: lastPage })
      return
    }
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

watch([keyword, filter, page], load, { immediate: true })

/** 把状态写回 URL；type 为 ALL 时不带该参数（契约：省略即全部） */
function pushState(next: { q?: string; type?: FilterValue; page?: number }) {
  const q = normalizeQuery(next.q ?? keywordDraft.value)
  const type = next.type ?? filter.value
  const targetPage = next.page ?? 1
  const query: Record<string, string> = { q }
  if (type !== 'ALL') query.type = type
  if (targetPage > 1) query.page = String(targetPage)
  void router.push({ path: '/search', query })
}


function onPageChange(next: number) {
  pushState({ page: next })
}

function onKeywordSearch(value: string) {
  const q = normalizeQuery(value)
  if (!q) return
  pushState({ q, page: 1 })
}

function openHit(hit: GlobalSearchHit) {
  const target = searchTarget(hit)
  if (target) void router.push(target)
}

const emptyText = computed(() => `没有找到与「${keyword.value}」相关的结果`)
</script>

<template>
  <section class="oa-search-page">
    <div class="oa-search-page__panel">
      <!-- 工具栏：本页唯一的主区域 = 关键词输入 + 类型筛选 -->
      <header class="oa-search-page__bar">
        <a-input-search
          class="oa-search-page__input"
          v-model:value="keywordDraft"
          placeholder="搜索员工、任务、日程、通知"
          aria-label="搜索关键词"
          allow-clear
          @search="onKeywordSearch"
        />
        <a-radio-group v-model:value="filter" button-style="solid">
          <a-radio-button value="ALL">全部</a-radio-button>
          <a-radio-button v-for="type in SEARCH_TYPE_ORDER" :key="type" :value="type">
            {{ SEARCH_TYPE_LABELS[type] }}
          </a-radio-button>
        </a-radio-group>
      </header>

      <div class="oa-search-page__body">
        <!-- 没带关键词进来：给一句明确的引导，不发请求 -->
        <a-empty v-if="!isSearchable(keyword)" description="在顶栏搜索框输入关键词开始搜索" />

        <a-skeleton v-else-if="loading && !hits.length" active :paragraph="{ rows: 6 }" />

        <a-result
          v-else-if="error"
          status="error"
          title="搜索失败"
          :sub-title="`${error}。请稍后重试。`"
        >
          <template #extra><a-button type="primary" @click="load">重试</a-button></template>
        </a-result>

        <a-empty v-else-if="!hits.length" :description="emptyText">
          <span class="oa-search-page__hint">换个关键词，或把类型筛选切回「全部」试试。</span>
        </a-empty>

        <a-spin v-else :spinning="loading">
          <ul class="oa-search-list">
            <li v-for="hit in hits" :key="resultKey(hit)" class="oa-search-row">
              <span class="oa-search-row__type">{{ typeLabelOf(hit.type) }}</span>
              <div class="oa-search-row__main">
                <span class="oa-search-row__title">{{ hit.title }}</span>
                <span v-if="hit.subtitle" class="oa-search-row__subtitle">{{ hit.subtitle }}</span>
              </div>
              <a-button
                v-if="searchTarget(hit)"
                type="link"
                size="small"
                class="oa-search-row__open"
                :aria-label="`打开：${hit.title}`"
                @click="openHit(hit)"
              >
                打开
              </a-button>
            </li>
          </ul>
        </a-spin>
      </div>

      <footer v-if="total > SEARCH_PAGE_SIZE" class="oa-search-page__pager">
        <a-pagination
          v-bind="oaPaginationDefaults"
          :show-size-changer="false"
          :current="page"
          :page-size="SEARCH_PAGE_SIZE"
          :total="total"
          @change="onPageChange"
        />
      </footer>
    </div>
  </section>
</template>

<style scoped>
.oa-search-page {
  display: flex;
  flex: 1;
  min-height: 0;
}

.oa-search-page__panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-search-page__bar {
  display: flex;
  align-items: center;
  gap: var(--oa-space);
  flex: none;
  flex-wrap: wrap;
  padding: 14px var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-search-page__input { max-width: 320px; }

.oa-search-page__body {
  flex: 1;
  min-height: 0;
  padding: var(--oa-space-sm) var(--oa-space-lg) var(--oa-space);
  overflow: auto;
}

.oa-search-page__hint {
  display: block;
  margin-top: var(--oa-space-sm);
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-search-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.oa-search-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 10px;
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-search-row:last-child { border-bottom: none; }

.oa-search-row__type {
  flex: none;
  min-width: 40px;
  padding: 1px 6px;
  font-size: var(--oa-font-micro);
  line-height: 18px;
  text-align: center;
  color: var(--oa-primary);
  background: var(--oa-primary-soft);
  border-radius: var(--oa-radius-xs);
}

.oa-search-row__main { flex: 1; min-width: 0; }

.oa-search-row__title {
  display: block;
  overflow: hidden;
  font-size: var(--oa-font-small);
  color: var(--oa-text-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-search-row__subtitle {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  font-size: var(--oa-font-micro);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-search-row__open { flex: none; }

.oa-search-page__pager {
  display: flex;
  justify-content: center;
  flex: none;
  padding: var(--oa-space-sm) var(--oa-space-lg) var(--oa-space);
  border-top: 1px solid var(--oa-border-light);
}
</style>
