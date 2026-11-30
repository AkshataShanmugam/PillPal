import type { MedicineCatalogEntry, PillPalMedicine } from '@/components/pillpal-types'
import { logger } from '@/lib/logger'

export type ResolvedMedicine = PillPalMedicine & { name: string; dose: string; photo: string }

export function resolveMedicine(medicine: PillPalMedicine, catalog: MedicineCatalogEntry[]): ResolvedMedicine {
  const entry = catalog.find((item) => item.id === medicine.catalogId)
  if (!entry) logger.warn('medicine.resolve', 'Catalog entry missing for medicine', { medicineId: medicine.id, catalogId: medicine.catalogId })
  return { ...medicine, name: entry?.name ?? 'Unknown medicine', dose: entry?.dose ?? '', photo: entry?.photo ?? '' }
}

export function findOrCreateCatalogEntry(catalog: MedicineCatalogEntry[], name: string, dose: string, photo: string): { catalog: MedicineCatalogEntry[]; entry: MedicineCatalogEntry } {
  const normalizedName = name.trim().toLowerCase()
  const normalizedDose = dose.trim().toLowerCase()
  const existing = catalog.find((item) => item.name.trim().toLowerCase() === normalizedName && item.dose.trim().toLowerCase() === normalizedDose)
  if (existing) {
    logger.info('medicine.catalog', 'Reusing existing catalog entry', { catalogId: existing.id, name, dose })
    return { catalog, entry: existing }
  }
  const entry: MedicineCatalogEntry = { id: `catalog-${Date.now()}`, name: name.trim(), dose: dose.trim(), photo }
  logger.info('medicine.catalog', 'Created new catalog entry', { catalogId: entry.id, name, dose })
  return { catalog: [...catalog, entry], entry }
}
