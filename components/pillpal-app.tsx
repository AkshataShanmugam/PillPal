'use client'

import { useState } from 'react'
import PillPalEntry from '@/components/pillpal-entry'
import PillPalWorkspace from '@/components/pillpal-workspace'
import { initialPatientLinks, initialPatients, initialProfiles, type PillPalMedicine, type PillPalPatient, type PillPalPatientLink, type PillPalProfile, type PillPalRefill } from '@/components/pillpal-types'

type CreatePatientResult =
  | { status: 'created' | 'linked' }
  | { status: 'confirm-existing'; patientId: string; patientName: string }
  | { status: 'error'; message: string }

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

export default function PillPalApp() {
  const [profiles, setProfiles] = useState(initialProfiles)
  const [patients, setPatients] = useState(initialPatients)
  const [patientLinks, setPatientLinks] = useState(initialPatientLinks)
  const [refills, setRefills] = useState<PillPalRefill[]>([])
  const [activeProfileId, setActiveProfileId] = useState('')
  const [selectedPatientId, setSelectedPatientId] = useState('')
  const activeProfile = profiles.find((profile) => profile.id === activeProfileId)
  const visiblePatients = activeProfile ? patients.filter((patient) => canAccessPatient(activeProfile, patient, patientLinks)) : []
  const visiblePatientIds = new Set(visiblePatients.map((patient) => patient.id))
  const visibleLinks = patientLinks.filter((link) => visiblePatientIds.has(link.patientId))
  const visibleProfileIds = new Set([activeProfileId, ...visibleLinks.map((link) => link.profileId)])
  const visibleProfiles = profiles.filter((profile) => visibleProfileIds.has(profile.id))

  function choosePatientFor(profile: PillPalProfile) {
    return patients.find((patient) => canAccessPatient(profile, patient, patientLinks))?.id ?? ''
  }

  function signIn(phone: string) {
    const normalized = normalizeIndianPhone(phone)
    if (!normalized) return 'Enter a valid 10-digit number or a +91 number with 10 digits.'
    const profile = profiles.find((item) => item.phone === normalized)
    if (!profile) return 'No profile uses that number in this demo. Register first, or choose a sample profile.'
    setSelectedPatientId(choosePatientFor(profile))
    setActiveProfileId(profile.id)
    return null
  }

  function register(profile: Omit<PillPalProfile, 'id'>) {
    const normalized = normalizeIndianPhone(profile.phone)
    if (!profile.name.trim()) return 'Enter your name.'
    if (!normalized) return 'Enter a valid 10-digit number or a +91 number with 10 digits.'
    if (profiles.some((item) => item.phone === normalized)) return 'That phone number is already registered in this demo.'
    const nextProfile = { ...profile, phone: normalized, id: `profile-${Date.now()}` }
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
    if (profiles.some((item) => item.phone === normalized && item.id !== activeProfile.id)) return 'That number is already used by another profile.'
    setProfiles((current) => current.map((item) => item.id === activeProfile.id ? { ...item, phone: normalized } : item))
    return null
  }

  function addPatient(patient: Omit<PillPalPatient, 'id' | 'medicines' | 'patientProfileId'>, confirmPatientId?: string): CreatePatientResult {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return { status: 'error', message: 'Only a caregiver or pharmacist can create or link a patient.' }
    const normalized = normalizeIndianPhone(patient.phone)
    if (!normalized) return { status: 'error', message: 'Enter a valid 10-digit patient phone number.' }
    const existingPatient = patients.find((item) => item.phone === normalized)
    if (existingPatient) {
      const alreadyLinked = patientLinks.some((link) => link.patientId === existingPatient.id && link.profileId === activeProfile.id)
      if (alreadyLinked) {
        setSelectedPatientId(existingPatient.id)
        return { status: 'linked' }
      }
      if (confirmPatientId !== existingPatient.id) return { status: 'confirm-existing', patientId: existingPatient.id, patientName: existingPatient.name }
      setPatientLinks((current) => [...current, { profileId: activeProfile.id, patientId: existingPatient.id }])
      setSelectedPatientId(existingPatient.id)
      return { status: 'linked' }
    }
    if (confirmPatientId) return { status: 'error', message: 'That patient record changed. Please check the phone number again.' }
    const patientProfile = profiles.find((profile) => profile.role === 'patient' && profile.phone === normalized)
    const newPatient: PillPalPatient = { ...patient, phone: normalized, id: `patient-${Date.now()}`, patientProfileId: patientProfile?.id ?? '', medicines: [] }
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
    setPatientLinks((current) => [...current, { profileId: recipient.id, patientId }])
    return null
  }

  function updatePatient(patientId: string, update: (patient: PillPalPatient) => PillPalPatient) {
    if (!activeProfile || !visiblePatients.some((patient) => patient.id === patientId)) return
    setPatients((current) => current.map((patient) => patient.id === patientId ? update(patient) : patient))
  }

  function addMedicine(patientId: string, medicine: Omit<PillPalMedicine, 'id'>) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    updatePatient(patientId, (patient) => ({ ...patient, medicines: [...patient.medicines, { ...medicine, id: `medicine-${Date.now()}` }] }))
  }

  function updateMedicine(patientId: string, medicineId: string, details: Omit<PillPalMedicine, 'id'>) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    updatePatient(patientId, (patient) => ({ ...patient, medicines: patient.medicines.map((medicine) => medicine.id === medicineId ? { ...details, id: medicine.id, verifiedBy: '' } : medicine) }))
  }

  function verifyMedicine(patientId: string, medicineId: string) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    updatePatient(patientId, (patient) => ({ ...patient, medicines: patient.medicines.map((medicine) => medicine.id === medicineId ? { ...medicine, verifiedBy: activeProfile.name } : medicine) }))
  }

  function createRefill(patientId: string, medicine: PillPalMedicine) {
    if (!activeProfile || activeProfile.role !== 'patient') return
    const patient = visiblePatients.find((item) => item.id === patientId)
    const verifiedMedicine = patient?.medicines.find((item) => item.id === medicine.id && item.verifiedBy)
    if (!patient || !verifiedMedicine) return
    setRefills((current) => [{ id: `refill-${Date.now()}`, patientId: patient.id, medicineId: verifiedMedicine.id, medicineName: verifiedMedicine.name, createdAt: new Date().toISOString(), status: 'Pending confirmation' }, ...current])
  }

  function updateRefill(refillId: string, status: PillPalRefill['status']) {
    if (!activeProfile || (activeProfile.role !== 'caregiver' && activeProfile.role !== 'pharmacist')) return
    const refill = refills.find((item) => item.id === refillId && visiblePatientIds.has(item.patientId))
    if (!refill) return
    setRefills((current) => current.map((item) => item.id === refillId && item.patientId === refill.patientId ? { ...item, status } : item))
  }

  if (!activeProfile) return <PillPalEntry profiles={profiles} onChooseDemo={chooseDemoProfile} onSignIn={signIn} onRegister={register} />

  const safeSelectedPatient = visiblePatientIds.has(selectedPatientId) ? selectedPatientId : visiblePatients[0]?.id ?? ''

  return <PillPalWorkspace
    profile={activeProfile}
    profiles={visibleProfiles}
    patients={visiblePatients}
    patientLinks={visibleLinks}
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
