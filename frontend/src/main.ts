import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import Login from './Login.vue'
import List from './List.vue'
import Detail from './Detail.vue'
import Organization from './Organization.vue'
import Leave from './Leave.vue'
import './style.css'
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/login' },
    { path: '/login', component: Login },
    { path: '/approvals/:scope(todo|done)', component: List },
    { path: '/leave/new', component: Leave },
    { path: '/approvals/mine', component: Leave },
    { path: '/organization/:section(employees|departments)', component: Organization },
    { path: '/approvals/detail/:id', component: Detail },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: (_, __, saved) => saved ?? { top: 0 },
})
createApp(App).use(router).mount('#app')


