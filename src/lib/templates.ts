import type { Track } from './config'

/** One-tap track presets for CS and math students. `from` is filled with the term start when added. */
export const TEMPLATES: Omit<Track, 'daily'>[] & { hours?: number }[] = [
  { id: 'leetcode', name: 'LeetCode', kind: 'leetcode', unitTarget: 60, unitLabel: 'problems', hours: 1.5 },
  { id: 'mental-math', name: 'Mental math', kind: 'zetamac', unitTarget: 10, unitLabel: 'pts over baseline', hours: 0.25 },
  { id: 'probability', name: 'Probability', kind: 'probability', unitTarget: 100, unitLabel: 'problems', hours: 1 },
  { id: 'problem-sets', name: 'Problem sets', kind: 'generic', unitTarget: null, unitLabel: 'hours', hours: 2 },
  { id: 'proofs', name: 'Proofs', kind: 'generic', unitTarget: null, unitLabel: 'hours', hours: 1 },
  { id: 'project', name: 'Side project', kind: 'milestones', unitTarget: null, unitLabel: 'milestones', hours: 1.5 },
  { id: 'internships', name: 'Internship apps', kind: 'outreach', unitTarget: 40, unitLabel: 'applications', hours: 0.5 },
  { id: 'reading', name: 'Reading', kind: 'generic', unitTarget: null, unitLabel: 'hours', hours: 0.5 },
  { id: 'competitive', name: 'Competitive programming', kind: 'generic', unitTarget: null, unitLabel: 'hours', hours: 1 },
  { id: 'research', name: 'Research', kind: 'generic', unitTarget: null, unitLabel: 'hours', hours: 1 },
  { id: 'lecture-review', name: 'Lecture review', kind: 'generic', unitTarget: null, unitLabel: 'hours', hours: 0.5 },
  { id: 'gym', name: 'Gym', kind: 'generic', unitTarget: null, unitLabel: 'hours', hours: 1 },
] as never

export function fromTemplate(t: (typeof TEMPLATES)[number], start: string, existing: Track[]): Track {
  let id = t.id
  for (let i = 2; existing.some((x) => x.id === id); i++) id = `${t.id}-${i}`
  const { hours, ...rest } = t as Track & { hours?: number }
  return { ...rest, id, daily: [{ from: start, hours: hours ?? 1 }] }
}
