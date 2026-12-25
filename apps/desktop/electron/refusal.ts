import type { Answer, Problem } from '../src/shared/bridge.ts'

export class Refusal extends Error {
  readonly problem: Problem

  constructor(problem: Problem) {
    super(problem)
    this.problem = problem
  }
}

export const codeOf = (error: unknown) =>
  error instanceof Error && 'code' in error ? String(error.code) : null

function problemOf(error: unknown): Problem {
  if (error instanceof Refusal) return error.problem
  const code = codeOf(error)
  if (code === null) throw error
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'gone'
  return code === 'EEXIST' ? 'taken' : 'disk'
}

export async function answer<T>(work: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (error) {
    return { ok: false, problem: problemOf(error) }
  }
}
