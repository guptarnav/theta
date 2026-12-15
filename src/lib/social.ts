import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js'
import type { TermConfig } from './config'
import { addDays, type DayKey } from './day'
import { db } from './db'
import { minutesByDay, streaks, ZETAMAC_STANDARD } from './stats'
import { socialConfig } from './social-config'

let client: SupabaseClient | null = null
let clientKey = ''

export function sb(): SupabaseClient | null {
  const c = socialConfig()
  if (!c) return null
  const k = c.url + c.key
  if (!client || clientKey !== k) {
    client = createClient(c.url, c.key, { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true, storageKey: 'lockin-auth' } })
    clientKey = k
  }
  return client
}

export async function session(): Promise<Session | null> {
  const c = sb()
  if (!c) return null
  const { data } = await c.auth.getSession()
  return data.session
}

const redirect = () => location.origin + location.pathname + '#/friends'

export async function signInEmail(email: string) {
  const { error } = await sb()!.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect() } })
  if (error) throw error
}

export async function signInOAuth(provider: 'github' | 'google') {
  const { error } = await sb()!.auth.signInWithOAuth({ provider, options: { redirectTo: redirect() } })
  if (error) throw error
}

export async function signOut() {
  await sb()?.auth.signOut()
}

export interface Profile {
  id: string
  name: string
}

export async function myProfile(): Promise<Profile | null> {
  const s = await session()
  if (!s) return null
  const { data } = await sb()!.from('profiles').select('id,name').eq('id', s.user.id).maybeSingle()
  return data
}

export async function setName(name: string) {
  const s = await session()
  if (!s) throw new Error('Not signed in')
  const { error } = await sb()!.from('profiles').upsert({ id: s.user.id, name: name.trim().slice(0, 40) || 'Anonymous' })
  if (error) throw error
}

export interface Group {
  id: string
  name: string
  code: string
}

export async function myGroups(): Promise<Group[]> {
  const { data, error } = await sb()!.from('groups').select('id,name,code').order('created_at')
  if (error) throw error
  return data ?? []
}

export async function createGroup(name: string): Promise<Group> {
  const { data, error } = await sb()!.rpc('create_group', { group_name: name.trim().slice(0, 40) })
  if (error) throw error
  return data as Group
}

export async function joinGroup(code: string): Promise<Group> {
  const { data, error } = await sb()!.rpc('join_group', { invite: code })
  if (error) throw error
  return data as Group
}

export async function leaveGroup(groupId: string) {
  const s = await session()
  if (!s) return
  const { error } = await sb()!.from('group_members').delete().eq('group_id', groupId).eq('user_id', s.user.id)
  if (error) throw error
}

export interface Row {
  user_id: string
  name: string
  minutes: number
  problems: number
  zetamac_best: number
  streak: number
  active_days: number
}

export async function leaderboard(groupId: string, from: DayKey, to: DayKey): Promise<Row[]> {
  const { data, error } = await sb()!.rpc('leaderboard', { g: groupId, from_day: from, to_day: to })
  if (error) throw error
  return ((data ?? []) as Row[]).map((r) => ({ ...r, minutes: Number(r.minutes), problems: Number(r.problems), active_days: Number(r.active_days) }))
}

export interface DailyStat {
  day: DayKey
  minutes: number
  problems: number
  zetamac_best: number
  streak: number
}

/** Daily totals for the last n days. Only these numbers are shared with a group. */
export async function dailyStats(c: TermConfig, today: DayKey, n = 7): Promise<DailyStat[]> {
  const [logs, games, leet, prob] = await Promise.all([db.logs.toArray(), db.games.toArray(), db.leetcode.toArray(), db.probability.toArray()])
  const live = logs.filter((l) => !l.deleted)
  const byDay = minutesByDay(live)
  const out: DailyStat[] = []
  for (let i = n - 1; i >= 0; i--) {
    const day = addDays(today, -i)
    const problems =
      leet.filter((r) => !r.deleted).reduce((s, r) => s + r.history.filter((h) => h.day === day && h.status !== 'todo').length, 0) +
      prob.filter((r) => !r.deleted && r.day === day).length
    const zb = games.filter((g) => ZETAMAC_STANDARD(g) && g.day === day).reduce((m, g) => Math.max(m, g.score), 0)
    out.push({ day, minutes: Math.min(1440, Math.round(byDay.get(day) ?? 0)), problems, zetamac_best: zb, streak: streaks(byDay, c.streakMinHours, day).current })
  }
  return out
}

export async function publish(c: TermConfig, today: DayKey): Promise<boolean> {
  const s = await session()
  if (!s) return false
  const rows = (await dailyStats(c, today)).map((r) => ({ ...r, user_id: s.user.id, updated_at: new Date().toISOString() }))
  const { error } = await sb()!.from('daily_stats').upsert(rows)
  if (error) throw error
  return true
}
