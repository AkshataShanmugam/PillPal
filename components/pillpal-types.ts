export type PillPalRole = 'patient' | 'caregiver' | 'pharmacist'

export type PillPalProfile = {
  id: string
  name: string
  phone: string
  role: PillPalRole
}

export type PillPalMedicine = {
  id: string
  name: string
  cue: string
  dose: string
  schedule: string
  nicknames: string
  photo: string
  verifiedBy: string
}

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
  { id: 'patient-ravi-profile', name: 'Ravi Kumar', phone: '', role: 'patient' },
  { id: 'caregiver-meera', name: 'Meera Shah', phone: '', role: 'caregiver' },
  { id: 'caregiver-ajay', name: 'Ajay Shah', phone: '', role: 'caregiver' },
  { id: 'pharmacist-leena', name: 'Leena Patel', phone: '', role: 'pharmacist' },
]

export const initialPatients: PillPalPatient[] = [
  {
    id: 'patient-ravi', name: 'Ravi Kumar', phone: '', language: 'Hindi', patientProfileId: 'patient-ravi-profile',
    medicines: [
      { id: 'ravi-amlo', name: 'Amlodipine', cue: 'Morning BP tablet', dose: '5 mg', schedule: 'Morning · after breakfast', nicknames: 'BP tablet, pressure medicine', photo: '', verifiedBy: 'Leena Patel' },
      { id: 'ravi-met', name: 'Metformin', cue: 'Diabetes tablet', dose: '500 mg', schedule: 'Morning & evening · with food', nicknames: 'sugar tablet', photo: '', verifiedBy: 'Leena Patel' },
      { id: 'ravi-thy', name: 'Thyroxine', cue: 'Thyroid tablet', dose: '25 mcg', schedule: 'Morning · before breakfast', nicknames: 'thyroid medicine', photo: '', verifiedBy: '' },
    ],
  },
  { id: 'patient-sarita', name: 'Sarita Shah', phone: '', language: 'Marathi', patientProfileId: '', medicines: [] },
  { id: 'patient-mohan', name: 'Mohan Shah', phone: '', language: 'English', patientProfileId: '', medicines: [] },
]

export const initialPatientLinks: PillPalPatientLink[] = [
  { profileId: 'caregiver-meera', patientId: 'patient-ravi' },
  { profileId: 'caregiver-ajay', patientId: 'patient-ravi' },
  { profileId: 'pharmacist-leena', patientId: 'patient-ravi' },
  { profileId: 'caregiver-meera', patientId: 'patient-sarita' },
  { profileId: 'caregiver-ajay', patientId: 'patient-mohan' },
]
