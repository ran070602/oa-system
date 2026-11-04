<script setup lang="ts">
import UiIcon from './UiIcon.vue'
</script>

<template>
  <main class="login-page">
    <section class="intro">
      <span>协同办公</span>
      <h1>企业办公工作台</h1>
      <p>在一处提交申请、查看进度、处理审批。</p>
    </section>
    <section class="entry">
      <div>
        <UiIcon name="user"/>
        <h2>员工登录</h2>
        <p>员工认证接口正在开发，正式登录暂未开放。</p>
        <RouterLink to="/approvals/todo">进入演示工作台 →</RouterLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
.login-page { display: grid; grid-template-columns: 1fr 1fr; min-height: 100vh; }
.intro, .entry { display: grid; align-content: center; padding: clamp(32px, 6vw, 100px); }
.intro { background: #153765; color: white; }
.intro span { font-weight: 600; color: #c7dcff; }
.intro h1 { margin: 24px 0 0; }
.entry { background: #fff; }
.entry h2 { font-size: 28px; margin-top: 12px; }
.entry p { color: #536278; }
.entry a { display: inline-block; margin-top: 12px; background: #205ed7; color: white; padding: 10px 20px; border-radius: 6px; }
@media (max-width: 720px) { .login-page { grid-template-columns: 1fr; } }
</style>
