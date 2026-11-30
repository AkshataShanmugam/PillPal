import { logger } from '@/lib/logger'

export function loadFromStorage<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch (error) {
    logger.warn('storage.load', 'Failed to read from localStorage', { key, message: (error as Error).message })
    return null
  }
}

export function saveToStorage<T>(key: string, value: T) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    logger.warn('storage.save', 'Failed to write to localStorage', { key, message: (error as Error).message })
  }
}
