import { ref } from 'vue'

// Fictional fixtures for the demo approver, Li Ning.
export const tasks = [
  { id: '01', name: '张敏', type: '年假', dates: '11月9日 — 11月10日', submitted: '11月4日 09:12', level: '二级审批', reason: '家庭事务，工作已交接。', first: '王晨', firstTime: '11月4日 11:03' },
  { id: '02', name: '王晨', type: '事假', dates: '11月12日', submitted: '11月4日 10:27', level: '一级审批', reason: '处理个人事务。', first: '', firstTime: '' },
  { id: '03', name: '刘洋', type: '年假', dates: '11月17日 — 11月19日', submitted: '11月4日 14:36', level: '二级审批', reason: '计划休假，项目材料已交接。', first: '陈琳', firstTime: '11月4日 15:10' },
]
type Decision = { opinion: string; time: string }
const key = 'oa-demo:li-ning:decisions:v1'
function read(): Record<string, Decision> {
  const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
  return Object.fromEntries(tasks.flatMap(({ id }) => {
    const item = saved?.[id]
    return typeof item?.time === 'string' && typeof item.opinion === 'string' ? [[id, item]] : []
  }))
}
export const decisions = ref(read())
export function approve(id: string, opinion: string) {
  if (decisions.value[id] || !tasks.some(task => task.id === id)) return
  const next = { ...decisions.value, [id]: { opinion: opinion.trim(), time: new Date().toLocaleString('zh-CN', { hour12: false }) } }
  sessionStorage.setItem(key, JSON.stringify(next))
  decisions.value = next
}
