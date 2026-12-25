import type { Answer } from '../../shared/bridge'

export const orDisk = <T>(asked: Promise<Answer<T>>): Promise<Answer<T>> =>
  asked.catch(() => ({ ok: false, problem: 'disk' }))

export const problemIn = (answered: Answer<unknown>) => (answered.ok ? null : answered.problem)
