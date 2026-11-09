import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { themeCssVariables } from '../src/theme'

/**
 * 设计令牌 CSS 变量的完整性守卫。
 *
 * 背景：样式表通过 `var(--oa-*)` 引用 `src/theme/tokens.ts` 的令牌，
 * 但 CSS 变量写错名字**不会报错**，只会静默失效（例如把 `--oa-space` 写成不存在的
 * `--oa-space-base`，声明会被整条丢弃）。这个测试把「代码里用到的变量」
 * 与「themeCssVariables 里映射的变量」做全量比对，缺一个就失败。
 *
 * 新增令牌时：改 tokens.ts → 补 css-variables.ts 映射 → 本测试自动覆盖。
 */

// 用 cwd 而不是 import.meta.url：vitest 的 happy-dom 环境里 import.meta.url 不是 file scheme。
// `npm test` 在 frontend/ 下执行，cwd 即工程根目录。
const SRC_DIR = join(process.cwd(), 'src')
const SCANNED = /\.(vue|css|ts)$/

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      collectFiles(full, out)
    } else if (SCANNED.test(entry)) {
      out.push(full)
    }
  }
  return out
}

describe('设计令牌 CSS 变量', () => {
  it('样式里引用的 var(--oa-*) 都必须在 themeCssVariables 中有映射', () => {
    const declared = new Set(Object.keys(themeCssVariables))
    const used = new Map<string, string>()

    for (const file of collectFiles(SRC_DIR)) {
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/var\((--oa-[a-z0-9-]+)\)/g)) {
        if (!used.has(match[1])) used.set(match[1], file.replace(SRC_DIR, 'src'))
      }
    }

    // 至少确认扫描确实读到了东西，避免路径写错导致「空集合 vs 空集合」的假绿
    expect(used.size).toBeGreaterThan(20)

    const missing = [...used.entries()]
      .filter(([name]) => !declared.has(name))
      .map(([name, file]) => `${name}（首次出现于 ${file}）`)

    expect(missing).toEqual([])
  })

  it('themeCssVariables 的每个值都非空', () => {
    const empty = Object.entries(themeCssVariables)
      .filter(([, value]) => !value.trim())
      .map(([name]) => name)
    expect(empty).toEqual([])
  })
})
