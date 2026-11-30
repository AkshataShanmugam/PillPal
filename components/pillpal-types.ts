export type PillPalRole = 'patient' | 'caregiver' | 'pharmacist'

export type PillPalProfile = {
  id: string
  name: string
  phone: string
  role: PillPalRole
}

export type MedicineCatalogEntry = {
  id: string
  name: string
  dose: string
  photo: string
}

export type PillPalMedicine = {
  id: string
  catalogId: string
  cue: string
  schedule: string
  nicknames: string
  verifiedBy: string
}

export type MedicineDraft = { name: string; cue: string; dose: string; schedule: string; nicknames: string; photo: string }

export type PillPalPatient = {
  id: string
  name: string
  phone: string
  language: string
  patientProfileId: string
  medicines: PillPalMedicine[]
}

export type PillPalPatientLink = {
  profileId: string
  patientId: string
}

export type PillPalRefill = {
  id: string
  patientId: string
  medicineId: string
  medicineName: string
  createdAt: string
  status: 'Pending confirmation' | 'Confirmed' | 'Ready for pickup'
}

export const initialProfiles: PillPalProfile[] = [
  { id: 'patient-ravi-profile', name: 'Ravi Kumar', phone: '+919876500001', role: 'patient' },
  { id: 'caregiver-meera', name: 'Meera Shah', phone: '+919876500002', role: 'caregiver' },
  { id: 'caregiver-ajay', name: 'Ajay Shah', phone: '+919876500003', role: 'caregiver' },
  { id: 'pharmacist-leena', name: 'Leena Patel', phone: '+919876500004', role: 'pharmacist' },
]

export const initialCatalog: MedicineCatalogEntry[] = [
  { id: 'catalog-amlodipine-5mg', name: 'Amlodipine', dose: '5 mg', photo: '/placeholder.jpg' },
  { id: 'catalog-metformin-500mg', name: 'Metformin', dose: '500 mg', photo: '/placeholder.jpg' },
  { id: 'catalog-thyroxine-25mcg', name: 'Thyroxine', dose: '25 mcg', photo: '/placeholder.jpg' },
]

export const initialPatients: PillPalPatient[] = [
  {
    id: 'patient-ravi', name: 'Ravi Kumar', phone: '+919876500001', language: 'Hindi', patientProfileId: 'patient-ravi-profile',
    medicines: [
      { id: 'ravi-amlo', catalogId: 'catalog-amlodipine-5mg', cue: 'Morning BP tablet', schedule: 'Morning · after breakfast', nicknames: 'BP tablet, pressure medicine', verifiedBy: 'Leena Patel' },
      { id: 'ravi-met', catalogId: 'catalog-metformin-500mg', cue: 'Diabetes tablet', schedule: 'Morning & evening · with food', nicknames: 'sugar tablet', verifiedBy: 'Leena Patel' },
      { id: 'ravi-thy', catalogId: 'catalog-thyroxine-25mcg', cue: 'Thyroid tablet', schedule: 'Morning · before breakfast', nicknames: 'thyroid medicine', verifiedBy: '' },
    ],
  },
]

export const initialPatientLinks: PillPalPatientLink[] = [
  { profileId: 'caregiver-meera', patientId: 'patient-ravi' },
  { profileId: 'caregiver-ajay', patientId: 'patient-ravi' },
  { profileId: 'pharmacist-leena', patientId: 'patient-ravi' },
]
