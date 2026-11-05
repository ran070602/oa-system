<script setup lang="ts">
import { useRoute } from 'vue-router'
const route = useRoute()
</script>

<template><section><div class="page-heading"><div><h1>{{ route.meta.title }}</h1><p>请假审批正式业务接口尚未提供。</p></div></div><el-empty description="功能开发中"><el-tag type="info">不会调用 /api/dev/flowable/**</el-tag></el-empty></section></template>
