'use client'

import { useEffect, useState } from 'react'
import PillPalEntry from '@/components/pillpal-entry'
import PillPalWorkspace from '@/components/pillpal-workspace'
import { initialCatalog, initialPatientLinks, initialPatients, initialProfiles, type MedicineCatalogEntry, type MedicineDraft, type PillPalMedicine, type PillPalPatient, type PillPalPatientLink, type PillPalProfile, type PillPalRefill } from '@/components/pillpal-types'
import { findOrCreateCatalogEntry, resolveMedicine } from '@/lib/medicine'
import { logger } from '@/lib/logger'
import { loadFromStorage, saveToStorage } from '@/lib/storage'

type CreatePatientResult =
  | { status: 'created' | 'linked' }
  | { status: 'confirm-existing'; patientId: string; patientName: string }
  | { status: 'error'; message: string }

type PersistedState = {
  profiles: PillPalProfile[]
  patients: PillPalPatient[]
  patientLinks: PillPalPatientLink[]
  refills: PillPalRefill[]
  catalog: MedicineCatalogEntry[]
  activeProfileId: string
  selectedPatientId: string
}

const STORAGE_KEY = 'pillpal:v1:state'

function normalizeIndianPhone(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 10) return `+91${digits}`
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`
  return null
}

function canAccessPatient(profile: PillPalProfile, patient: PillPalPatient, links: PillPalPatientLink[]) {
  return profile.role === 'patient'
    ? patient.patientProfileId === profile.id
    : links.some((link) => link.patientId === patient.id && link.profileId === profile.id)
}

// A caregiver may only ever be linked to one patient; a pharmacist may be linked to many.
function caregiverPatientLimitError(profile: PillPalProfile, patientId: string, links: PillPalPatientLink[]): string | null {
  if (profile.role !== 'caregiver') return null
  const existingLink = links.find((link) => link.profileId === profile.id && link.patientId !== patientId)
  if (!existingLink) return null
  return 'This caregiver is already linked to a different patient. A caregiver can only be linked to one patient in this demo.'
}

export default function PillPalApp() {
  const [profiles, setProfiles] = useState(initialProfiles)
  const [patients, setPatients] = useState(initialPatients)
  const [patientLinks, setPatientLinks] = useState(initialPatientLinks)
  const [refills, setRefills] = useState<PillPalRefill[]>([])
  const [catalog, setCatalog] = useState<MedicineCatalogEntry[]>(initialCatalog)
  const [activeProfileId, setActiveProfileId] = useState('')
  const [selectedPatientId, setSelectedPatientId] = useState('')
  const activeProfile = profiles.find((profile) => profile.id === activeProfileId)
  const visiblePatients = activeProfile ? patients.filter((patient) => canAccessPatient(activeProfile, patient, patientLinks)) : []
  const visiblePatientIds = new Set(visiblePatients.map((patient) => patient.id))
  const visibleLinks = patientLinks.filter((link) => visiblePatientIds.has(link.patientId))
  const visibleProfileIds = new Set([activeProfileId, ...visibleLinks.map((link) => link.profileId)])
  const visibleProfiles = profiles.filter((profile) => visibleProfileIds.has(profile.id))

  useEffect(() => {
    const saved = loadFromStorage<PersistedState>(STORAGE_KEY)
    if (!saved) {
      logger.info('app.storage', 'No saved session found, using seed data')
      return
    }
    logger.info('app.storage', 'Restored saved session from localStorage')
    setProfiles(saved.profiles)
    setPatients(saved.patients)
    setPatientLinks(saved.patientLinks)
    setRefills(saved.refills)
    setCatalog(saved.catalog)
    setActiveProfileId(saved.activeProfileId)
    setSelectedPatientId(saved.selectedPatientId)
  }, [])

  useEffect(() => {
    saveToStorage<PersistedState>(STORAGE_KEY, { profiles, patients, patientLinks, refills, catalog, activeProfileId, selectedPatientId })
  }, [profiles, patients, patientLinks, refills, catalog, activeProfileId, selectedPatientId])

  function choosePatientFor(profile: PillPalProfile) {
    return patients.find((patient) => canAccessPatient(profile, patient, patientLinks))?.id ?? ''
  }

  function signIn(phone: string) {
    const normalized = normalizeIndianPhone(phone)
    if (!normalized) return 'Enter a valid 10-digit number or a +91 number with 10 digits.'
    const profile = profiles.find((item) => item.phone === normalized)
    if (!profile) {
      logger.warn('app.signIn', 'No profile found for phone number')
      return 'No profile uses that number in this demo. Register first, or choose a sample profile.'
    }
    logger.info('app.signIn', 'Signed in', { profileId: profile.id, role: profile.role })
    setSelectedPatientId(choosePatientFor(profile))
    setActiveProfileId(profile.id)
    return null
  }

  function register(profile: Omit<PillPalProfile, 'id'>) {
    const normalized = normalizeIndianPhone(profile.phone)
    if (!profile.name.trim()) return 'Enter your name.'
    if (!normalized) return 'Enter a valid 10-digit number or a +91 number with 10 digits.'
    if (profiles.some((item) => item.phone === normalized)) {
      logger.warn('app.register', 'Blocked: phone number already registered')
      return 'That phone number is already registered in this demo.'
    }
    const nextProfile = { ...profile, phone: normalized, id: `profile-${Date.now()}` }
    logger.info('app.register', 'Registered new profile', { profileId: nextProfile.id, role: nextProfile.role })
    setProfiles((current) => [...current, nextProfile])
    if (nextProfile.role === 'patient') {
      const matchingPatient = patients.find((patient) => patient.phone === normalized && !patient.patientProfileId)
      if (matchingPatient) setPatients((current) => current.map((patient) => patient.id === matchingPatient.id ? { ...patient, patientProfileId: nextProfile.id } : patient))
    }
    setSelectedPatientId('')
    setActiveProfileId(nextProfile.id)
    return null
  }

  function chooseDemoProfile(profileId: string) {
    const selectedProfile = profiles.find((profile) => profile.id === profileId)
    if (!selectedProfile) return
    setSelectedPatientId(choosePatientFor(selectedProfile))
    setActiveProfileId(selectedProfile.id)
  }

  function savePhone(phone: string) {
    if (!activeProfile) return 'Sign in to update this profile.'
    const normalized = normalizeIndianPhone(phone)
    if (!normalized) return 'Enter a valid 10-digit number or a +91 number with 10 digits.'
    if (profiles.some((item) => item.phone === normalized && item.id !== activeProfile.id)) {
      logger.warn('app.savePhone', 'Blocked: phone number already used by another profile', { profileId: activeProfile.id })
      return 'That number is already used by another profile.'
    }
    logger.info('app.savePhone', 'Phone number updated', { profileId: activeProfile.id })
    setProfiles((current) => current.map((item) => item.id === activeProfile.id ? { ...item, phone: normalized } : item))
    return null
  }

  function addPatient(patient: Omit<PillPalPatient, 'id' | 'medicines' | 'patientProfileId'>, confirmPatientId?: string): CreatePatientResult {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return { status: 'error', message: 'Only a caregiver or pharmacist can create or link a patient.' }
    const normalized = normalizeIndianPhone(patient.phone)
    if (!normalized) return { status: 'error', message: 'Enter a valid 10-digit patient phone number.' }
    const existingPatient = patients.find((item) => item.phone === normalized)
    if (existingPatient) {
      const limitError = caregiverPatientLimitError(activeProfile, existingPatient.id, patientLinks)
      if (limitError) {
        logger.warn('app.addPatient', 'Blocked: caregiver already linked to a different patient', { profileId: activeProfile.id, patientId: existingPatient.id })
        return { status: 'error', message: limitError }
      }
      const alreadyLinked = patientLinks.some((link) => link.patientId === existingPatient.id && link.profileId === activeProfile.id)
      if (alreadyLinked) {
        logger.info('app.addPatient', 'Already linked to existing patient', { profileId: activeProfile.id, patientId: existingPatient.id })
        setSelectedPatientId(existingPatient.id)
        return { status: 'linked' }
      }
      if (confirmPatientId !== existingPatient.id) return { status: 'confirm-existing', patientId: existingPatient.id, patientName: existingPatient.name }
      logger.info('app.addPatient', 'Linked to existing patient', { profileId: activeProfile.id, patientId: existingPatient.id })
      setPatientLinks((current) => [...current, { profileId: activeProfile.id, patientId: existingPatient.id }])
      setSelectedPatientId(existingPatient.id)
      return { status: 'linked' }
    }
    if (confirmPatientId) return { status: 'error', message: 'That patient record changed. Please check the phone number again.' }
    const newPatientLimitError = caregiverPatientLimitError(activeProfile, '', patientLinks)
    if (newPatientLimitError) {
      logger.warn('app.addPatient', 'Blocked: caregiver already linked to a different patient', { profileId: activeProfile.id })
      return { status: 'error', message: newPatientLimitError }
    }
    const patientProfile = profiles.find((profile) => profile.role === 'patient' && profile.phone === normalized)
    const newPatient: PillPalPatient = { ...patient, phone: normalized, id: `patient-${Date.now()}`, patientProfileId: patientProfile?.id ?? '', medicines: [] }
    logger.info('app.addPatient', 'Created new patient', { profileId: activeProfile.id, patientId: newPatient.id })
    setPatients((current) => [...current, newPatient])
    setPatientLinks((current) => [...current, { profileId: activeProfile.id, patientId: newPatient.id }])
    setSelectedPatientId(newPatient.id)
    return { status: 'created' }
  }

  function shareCaregiver(patientId: string, phone: string) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return 'Only a linked caregiver or pharmacist can manage demo sharing.'
    const normalized = normalizeIndianPhone(phone)
    if (!normalized) return 'Enter a valid 10-digit number or a +91 number with 10 digits.'
    const recipient = profiles.find((item) => item.phone === normalized && (item.role === 'caregiver' || item.role === 'pharmacist'))
    if (!recipient) return 'No registered caregiver or pharmacist has that phone number in this demo.'
    if (!visiblePatients.some((item) => item.id === patientId)) return 'Patient profile not found in your linked care list.'
    if (patientLinks.some((link) => link.patientId === patientId && link.profileId === recipient.id)) return 'That care-team member is already linked to this patient.'
    const limitError = caregiverPatientLimitError(recipient, patientId, patientLinks)
    if (limitError) {
      logger.warn('app.shareCaregiver', 'Blocked: recipient caregiver already linked to a different patient', { recipientId: recipient.id, patientId })
      return limitError
    }
    logger.info('app.shareCaregiver', 'Linked care-team member to patient', { recipientId: recipient.id, patientId })
    setPatientLinks((current) => [...current, { profileId: recipient.id, patientId }])
    return null
  }

  function updatePatient(patientId: string, update: (patient: PillPalPatient) => PillPalPatient) {
    if (!activeProfile || !visiblePatients.some((patient) => patient.id === patientId)) return
    setPatients((current) => current.map((patient) => patient.id === patientId ? update(patient) : patient))
  }

  function addMedicine(patientId: string, draft: MedicineDraft) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    const { catalog: nextCatalog, entry } = findOrCreateCatalogEntry(catalog, draft.name, draft.dose, draft.photo)
    setCatalog(nextCatalog)
    logger.info('app.addMedicine', 'Medicine added to patient', { patientId, catalogId: entry.id })
    updatePatient(patientId, (patient) => ({ ...patient, medicines: [...patient.medicines, { id: `medicine-${Date.now()}`, catalogId: entry.id, cue: draft.cue, schedule: draft.schedule, nicknames: draft.nicknames, verifiedBy: '' }] }))
  }

  function updateMedicine(patientId: string, medicineId: string, draft: MedicineDraft) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    const { catalog: nextCatalog, entry } = findOrCreateCatalogEntry(catalog, draft.name, draft.dose, draft.photo)
    setCatalog(nextCatalog)
    logger.info('app.updateMedicine', 'Medicine updated, verification reset', { patientId, medicineId, catalogId: entry.id })
    updatePatient(patientId, (patient) => ({ ...patient, medicines: patient.medicines.map((medicine) => medicine.id === medicineId ? { id: medicine.id, catalogId: entry.id, cue: draft.cue, schedule: draft.schedule, nicknames: draft.nicknames, verifiedBy: '' } : medicine) }))
  }

  function verifyMedicine(patientId: string, medicineId: string) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    logger.info('app.verifyMedicine', 'Medicine verified', { patientId, medicineId, verifiedBy: activeProfile.name })
    updatePatient(patientId, (patient) => ({ ...patient, medicines: patient.medicines.map((medicine) => medicine.id === medicineId ? { ...medicine, verifiedBy: activeProfile.name } : medicine) }))
  }

  function createRefill(patientId: string, medicine: PillPalMedicine) {
    if (!activeProfile || activeProfile.role !== 'patient') return
    const patient = visiblePatients.find((item) => item.id === patientId)
    const verifiedMedicine = patient?.medicines.find((item) => item.id === medicine.id && item.verifiedBy)
    if (!patient || !verifiedMedicine) {
      logger.warn('app.createRefill', 'Refused: medicine not found or not verified', { patientId, medicineId: medicine.id })
      return
    }
    const resolved = resolveMedicine(verifiedMedicine, catalog)
    logger.info('app.createRefill', 'Refill created', { patientId, medicineId: verifiedMedicine.id })
    setRefills((current) => [{ id: `refill-${Date.now()}`, patientId: patient.id, medicineId: verifiedMedicine.id, medicineName: resolved.name, createdAt: new Date().toISOString(), status: 'Pending confirmation' }, ...current])
  }

  function updateRefill(refillId: string, status: PillPalRefill['status']) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    const refill = refills.find((item) => item.id === refillId && visiblePatientIds.has(item.patientId))
    if (!refill) return
    logger.info('app.updateRefill', 'Refill status updated', { refillId, status })
    setRefills((current) => current.map((item) => item.id === refillId && item.patientId === refill.patientId ? { ...item, status } : item))
  }

  if (!activeProfile) return <PillPalEntry profiles={profiles} onChooseDemo={chooseDemoProfile} onSignIn={signIn} onRegister={register} />

  const safeSelectedPatient = visiblePatientIds.has(selectedPatientId) ? selectedPatientId : visiblePatients[0]?.id ?? ''

  return <PillPalWorkspace
    profile={activeProfile}
    profiles={visibleProfiles}
    patients={visiblePatients}
    patientLinks={visibleLinks}
    catalog={catalog}
    refills={refills.filter((refill) => visiblePatientIds.has(refill.patientId))}
    selectedPatientId={safeSelectedPatient}
    onSelectPatient={(patientId) => { if (visiblePatientIds.has(patientId)) setSelectedPatientId(patientId) }}
    onSignOut={() => { setActiveProfileId(''); setSelectedPatientId('') }}
    onAddPatient={addPatient}
    onShareCaregiver={shareCaregiver}
    onSavePhone={savePhone}
    onAddMedicine={addMedicine}
    onUpdateMedicine={updateMedicine}
    onVerifyMedicine={verifyMedicine}
    onCreateRefill={createRefill}
    onUpdateRefill={updateRefill}
  />
}
