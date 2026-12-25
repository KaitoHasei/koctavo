export type Greeting = 'morning' | 'noon' | 'afternoon' | 'evening'

export function greetingAt(hour: number): Greeting {
  if (hour >= 4 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 13) return 'noon'
  return hour >= 13 && hour < 18 ? 'afternoon' : 'evening'
}
