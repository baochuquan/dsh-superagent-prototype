import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { initializeRoleModel } from '../src/app/role-models.ts'

function fixture({ header, events }: { header?: unknown; events?: readonly { type: string }[] } = {}) {
  const ctx = new Context()
  const resolveCallConfig = vi.fn(async (value: unknown) => value)
  const flush = vi.fn(async () => {})
  ctx.reflect.provide('llm', { resolveCallConfig })
  ctx.reflect.provide('sessionPersistence', { flush })
  const select = vi.fn()
  const agent = {
    session: { requestHeader: () => header, snapshotEvents: () => events ?? [] },
    model: { select },
  } as unknown as Agent
  return { ctx, agent, resolveCallConfig, flush, select }
}

it('records the role model on a fresh Session without changing the global default', async () => {
  const { ctx, agent, resolveCallConfig, flush, select } = fixture()
  await initializeRoleModel(ctx, agent, { provider: 'worker-provider', model: 'worker-model', reasoningEffort: 'high' })
  expect(resolveCallConfig).toHaveBeenCalledWith({ provider: 'worker-provider', model: 'worker-model',
    reasoningEffort: ReasoningEffortId('high') })
  expect(select).toHaveBeenCalledWith({ provider: 'worker-provider', model: 'worker-model',
    reasoningEffort: ReasoningEffortId('high') })
  expect(flush).toHaveBeenCalledOnce()
})

it.each(['header', 'selection'])('preserves a resumed Session with an existing %s', async kind => {
  const existing = { provider: 'existing', model: 'keep' }
  const { ctx, agent, resolveCallConfig, flush, select } = fixture(kind === 'header'
    ? { header: { config: existing } }
    : { events: [{ type: 'model/selection' }] })
  await initializeRoleModel(ctx, agent, { provider: 'worker', model: 'new' })
  expect(resolveCallConfig).not.toHaveBeenCalled()
  expect(select).not.toHaveBeenCalled()
  expect(flush).not.toHaveBeenCalled()
})

it('leaves the host model when unset, and fails unavailable routes before selecting one', async () => {
  const { ctx, agent, resolveCallConfig, flush, select } = fixture()
  await initializeRoleModel(ctx, agent, null)
  expect(select).not.toHaveBeenCalled()
  expect(flush).not.toHaveBeenCalled()
  resolveCallConfig.mockRejectedValueOnce(new Error('unknown provider'))
  await expect(initializeRoleModel(ctx, agent, { provider: 'unknown', model: 'x' })).rejects.toThrow('unknown provider')
  expect(select).not.toHaveBeenCalled()
  expect(flush).not.toHaveBeenCalled()
})
