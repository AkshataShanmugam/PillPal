'use client'

import { useState } from 'react'
import { ArrowRight, Bell, Check, ChevronDown, Heart, Mic, Phone, Pill, Plus, ShieldCheck, UserRoundPlus, Users, Volume2, X } from 'lucide-react'
import type { PillPalMedicine, PillPalPatient, PillPalPatientLink, PillPalProfile, PillPalRefill } from '@/components/pillpal-types'

type CreatePatientResult =
  | { status: 'created' | 'linked' }
  | { status: 'confirm-existing'; patientId: string; patientName: string }
  | { status: 'error'; message: string }

type WorkspaceProps = {
  profile: PillPalProfile
  profiles: PillPalProfile[]
  patients: PillPalPatient[]
  patientLinks: PillPalPatientLink[]
  refills: PillPalRefill[]
  selectedPatientId: string
  onSelectPatient: (patientId: string) => void
  onSignOut: () => void
  onAddPatient: (patient: Omit<PillPalPatient, 'id' | 'medicines' | 'patientProfileId'>, confirmPatientId?: string) => CreatePatientResult
  onShareCaregiver: (patientId: string, phone: string) => string | null
  onSavePhone: (phone: string) => string | null
  onAddMedicine: (patientId: string, medicine: Omit<PillPalMedicine, 'id'>) => void
  onUpdateMedicine: (patientId: string, medicineId: string, medicine: Omit<PillPalMedicine, 'id'>) => void
  onVerifyMedicine: (patientId: string, medicineId: string) => void
  onCreateRefill: (patientId: string, medicine: PillPalMedicine) => void
  onUpdateRefill: (refillId: string, status: PillPalRefill['status']) => void
}

const normalizePhone = (value: string) => value.replace(/[^\d+]/g, '')
const normalizeIndianPhone = (value: string) => {
  const digits = value.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `+91${digits}`
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`
  return null
}
const maskPhone = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits.length === 12 && digits.startsWith('91') ? `+91 ${digits.slice(2, 5)}••••${digits.slice(-2)}` : `+${digits.slice(0, 2)} ${digits.slice(2, 5)}••••${digits.slice(-2)}`
}
const roleTitle = { patient: 'Patient view', caregiver: 'Caregiver view', pharmacist: 'Pharmacist view' }
const speechLocales: Record<string, string> = { English: 'en-IN', Hindi: 'hi-IN', Marathi: 'mr-IN', Tamil: 'ta-IN', Telugu: 'te-IN' }

export default function PillPalWorkspace(props: WorkspaceProps) {
  const { profile, profiles, patients, patientLinks, refills, selectedPatientId, onSelectPatient, onSignOut } = props
  const [notice, setNotice] = useState('')
  const [showPatientForm, setShowPatientForm] = useState(false)
  const [pendingPatientLink, setPendingPatientLink] = useState<{ id: string; name: string } | null>(null)
  const [showShareForm, setShowShareForm] = useState(false)
  const [showPhoneForm, setShowPhoneForm] = useState(false)
  const [showMedicineForm, setShowMedicineForm] = useState(false)
  const [editingMedicineId, setEditingMedicineId] = useState('')
  const [phoneDraft, setPhoneDraft] = useState(profile.phone)
  const [shareDraft, setShareDraft] = useState('')
  const [patientDraft, setPatientDraft] = useState({ name: '', phone: '', language: 'English' })
  const [medicineDraft, setMedicineDraft] = useState({ name: '', cue: '', dose: '', schedule: '', nicknames: '', photo: '' })
  const [matchedMedicine, setMatchedMedicine] = useState<PillPalMedicine | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [listening, setListening] = useState(false)
  const visiblePatients = patients
  const patient = visiblePatients.find((item) => item.id === selectedPatientId) ?? visiblePatients[0]
  const verifiedMedicines = patient?.medicines.filter((medicine) => medicine.verifiedBy) ?? []
  const careTeam = patient ? patientLinks.filter((link) => link.patientId === patient.id).map((link) => profiles.find((item) => item.id === link.profileId)).filter((item): item is PillPalProfile => Boolean(item)) : []
  const patientRefills = refills.filter((item) => item.patientId === patient?.id)
  const isPatient = profile.role === 'patient'
  const canManage = profile.role === 'caregiver' || profile.role === 'pharmacist'

  function matchMedicine(transcript: string) {
    if (!patient) return
    const query = transcript.toLowerCase()
    const match = patient.medicines.filter((medicine) => medicine.verifiedBy).find((medicine) => [medicine.name, medicine.cue, medicine.nicknames].some((term) => term.toLowerCase().split(',').some((part) => part.trim() && query.includes(part.trim()))))
    setListening(false)
    setConfirmed(false)
    if (!match) {
      setMatchedMedicine(null)
      setNotice('I couldn’t match that clearly, so I won’t guess. Try again or ask your caregiver.')
      return
    }
    setNotice('')
    setMatchedMedicine(match)
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(`${match.cue}. ${match.name}, ${match.dose}. Is this the medicine you mean?`)
      utterance.lang = speechLocales[patient.language] ?? 'en-IN'
      window.speechSynthesis.speak(utterance)
    }
  }

  function startVoice() {
    setNotice('')
    setMatchedMedicine(null)
    setConfirmed(false)
    const SpeechRecognitionAPI = (window as Window & { SpeechRecognition?: new () => SpeechRecognizer; webkitSpeechRecognition?: new () => SpeechRecognizer }).SpeechRecognition
      || (window as Window & { webkitSpeechRecognition?: new () => SpeechRecognizer }).webkitSpeechRecognition
    if (!SpeechRecognitionAPI) {
      setNotice('Voice recognition is not available here. Use the sample phrase below to try the matching flow.')
      return
    }
    const recognition = new SpeechRecognitionAPI()
    recognition.lang = speechLocales[patient?.language ?? 'English'] ?? 'en-IN'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onstart = () => setListening(true)
    recognition.onend = () => setListening(false)
    recognition.onerror = () => { setListening(false); setNotice('I couldn’t hear that clearly. Please try again.') }
    recognition.onresult = (event) => matchMedicine(event.results[0][0].transcript)
    recognition.start()
  }

  function submitPatient(confirmPatientId?: string) {
    const phone = normalizeIndianPhone(patientDraft.phone)
    if (!patientDraft.name.trim()) {
      setNotice('Enter the patient’s name.')
      return
    }
    if (!phone) {
      setNotice('Enter a valid 10-digit patient phone number.')
      return
    }
    const result = props.onAddPatient({ ...patientDraft, name: patientDraft.name.trim(), phone }, confirmPatientId)
    if (result.status === 'confirm-existing') {
      setPendingPatientLink({ id: result.patientId, name: result.patientName })
      setNotice('')
      return
    }
    if (result.status === 'error') {
      setNotice(result.message)
      return
    }
    setPendingPatientLink(null)
    setPatientDraft({ name: '', phone: '', language: 'English' })
    setShowPatientForm(false)
    setNotice(result.status === 'created' ? 'Patient created and linked to your care list.' : 'Existing patient linked to your care list.')
  }

  function savePatient(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submitPatient()
  }

  function saveMedicine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!patient) return
    const details = { ...medicineDraft, verifiedBy: editingMedicineId ? patient.medicines.find((medicine) => medicine.id === editingMedicineId)?.verifiedBy ?? '' : '' }
    if (editingMedicineId) {
      props.onUpdateMedicine(patient.id, editingMedicineId, details)
      setNotice('Medicine details updated. Re-check them against the prescription.')
    } else {
      props.onAddMedicine(patient.id, details)
      setNotice('Medicine added. Verify its details against the prescription before use.')
    }
    setEditingMedicineId('')
    setMedicineDraft({ name: '', cue: '', dose: '', schedule: '', nicknames: '', photo: '' })
    setShowMedicineForm(false)
  }

  function startRefill() {
    if (!patient || !matchedMedicine) return
    props.onCreateRefill(patient.id, matchedMedicine)
    setNotice(`Refill request created. Demo notices prepared for ${careTeam.length} linked care-team member${careTeam.length === 1 ? '' : 's'}; no messages were sent.`)
    setMatchedMedicine(null)
    setConfirmed(false)
  }

  return (
    <main className="pp-workspace">
      <header className="pp-workspace-header">
        <a className="pp-brand" href="#home" aria-label="PillPal home"><span className="pp-brand-icon"><Heart size={19} fill="currentColor" /></span><span>PillPal<small>CARE, WITH A VOICE</small></span></a>
        <div className="pp-header-right"><span className="pp-role-chip">{roleTitle[profile.role]}</span><span className="pp-header-person">{profile.name}</span><button className="pp-signout" onClick={onSignOut}>Switch profile</button></div>
      </header>

      <div className="pp-workspace-body">
        <aside className="pp-people-panel" id="care-list">
          <div className="pp-panel-title"><div><p className="pp-eyebrow">{profile.role === 'caregiver' ? 'YOUR PATIENTS' : 'PATIENT PROFILES'}</p><h2>Care list</h2></div><Users /></div>
          {visiblePatients.map((item) => <button key={item.id} className={`pp-person-choice ${item.id === patient?.id ? 'selected' : ''}`} onClick={() => { onSelectPatient(item.id); setMatchedMedicine(null); setConfirmed(false); setNotice('') }}><span className="pp-person-initial">{item.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span><strong>{item.name}</strong><small>{item.language} · {item.medicines.length} medicines</small></span><ArrowRight /></button>)}
          {canManage && <button className="pp-add-patient" onClick={() => { setShowPatientForm((open) => !open); setPendingPatientLink(null); setNotice('') }} aria-expanded={showPatientForm}><Plus /> Add patient</button>}
          {showPatientForm && <form className="pp-compact-form" onSubmit={savePatient}>
            <label>Patient name<input required value={patientDraft.name} onChange={(event) => setPatientDraft({ ...patientDraft, name: event.target.value })} /></label>
            <label>Patient phone number<input type="tel" inputMode="tel" required placeholder="10 digits or +91…" value={patientDraft.phone} onChange={(event) => { setPatientDraft({ ...patientDraft, phone: event.target.value }); setPendingPatientLink(null) }} /></label>
            <label>Preferred language<select value={patientDraft.language} onChange={(event) => setPatientDraft({ ...patientDraft, language: event.target.value })}><option>English</option><option>Hindi</option><option>Marathi</option><option>Tamil</option><option>Telugu</option></select></label>
            {pendingPatientLink ? <div className="pp-form-note" role="group" aria-label="Confirm existing patient"><strong>{pendingPatientLink.name}</strong><p>Is this the patient you mean?</p><div className="pp-form-split"><button type="button" className="pp-action-primary" onClick={() => submitPatient(pendingPatientLink.id)}>Yes, link patient</button><button type="button" className="pp-verify-button" onClick={() => { setPendingPatientLink(null); setNotice('No link was made. Check the patient phone number before continuing.') }}>No, go back</button></div></div> : <button type="submit" className="pp-action-primary">Find or create patient</button>}
          </form>}
          <div className="pp-demo-note"><ShieldCheck /><p>Demo workspace only. Don&apos;t add real health information.</p></div>
        </aside>

        <section className="pp-patient-workspace" id="home">
          <div className="pp-topline"><span>{roleTitle[profile.role]} <span aria-hidden="true">/</span> {patient?.name ?? 'Choose a patient'}</span><div>{isPatient && <label className="pp-patient-picker"><span className="sr-only">Choose patient profile</span><select aria-label="Choose patient profile" value={patient?.id ?? ''} onChange={(event) => { onSelectPatient(event.target.value); setMatchedMedicine(null); setConfirmed(false); setNotice('') }}>{visiblePatients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown /></label>}<button aria-label="Notifications" onClick={() => setNotice('You’re all caught up. Refill alerts are demo-only.')}><Bell /></button><button onClick={() => setShowPhoneForm((open) => !open)}><Phone /> {profile.phone ? 'My phone' : 'Add my phone'}</button></div></div>
          {showPhoneForm && <form className="pp-inline-phone" onSubmit={(event) => { event.preventDefault(); const error = props.onSavePhone(phoneDraft); if (error) setNotice(error); else { setShowPhoneForm(false); setNotice('Phone number saved in this demo session.') } }}><label htmlFor="own-phone">Your phone number</label><input id="own-phone" type="tel" inputMode="tel" value={phoneDraft} onChange={(event) => setPhoneDraft(event.target.value)} placeholder="10 digits or +91…" /><button type="submit">Save number</button></form>}
          {notice && <p className="pp-workspace-notice" role="status">{notice}</p>}

          {!patient ? <div className="pp-empty-panel"><Users /><h1>No patient selected</h1><p>Choose a patient profile to see medicines and care contacts.</p>{canManage && <a className="pp-empty-action" href="#care-list" onClick={() => setShowPatientForm(true)}>Add your first patient</a>}</div> : <>
            <div className="pp-patient-heading"><div><p className="pp-eyebrow">{isPatient ? 'YOUR MEDICINES AND CARE CIRCLE' : 'PATIENT PROFILE'}</p><h1>{isPatient ? `Hello, ${patient.name.split(' ')[0]}` : patient.name} <span>{patient.language}</span></h1><p>{isPatient ? 'Your medicines and the people here to help.' : `${patient.medicines.length} medicines · ${careTeam.length} linked care-team member${careTeam.length === 1 ? '' : 's'}`}</p></div><span className="pp-demo-badge">DEMO DATA</span></div>

            {isPatient && <section className="pp-voice-panel" aria-labelledby="voice-heading"><div><span className="pp-voice-label"><span /> YOUR VOICE ASSISTANT</span><h2 id="voice-heading">How can I help today?</h2><p>Say a medicine name or a familiar nickname.</p></div><button className={`pp-voice-button ${listening ? 'listening' : ''}`} onClick={startVoice} aria-label={listening ? 'Listening' : 'Start voice matching'}><Mic /></button><button className="pp-sample-phrase" onClick={() => matchMedicine(verifiedMedicines[0]?.nicknames.split(',')[0] || verifiedMedicines[0]?.name || '')}><Volume2 /> Try a sample: “My {verifiedMedicines[0]?.cue || 'medicine'} is running low”</button>
              {matchedMedicine && <div className="pp-match-card"><div><Pill /><span><small>I heard you ask about</small><strong>{matchedMedicine.cue}</strong><small>{matchedMedicine.name} · {matchedMedicine.dose}</small></span></div><button aria-label="No, this is not the right medicine" onClick={() => { setMatchedMedicine(null); setConfirmed(false); setNotice('No problem. I won’t request a refill.') }}><X /> No</button><button className="pp-yes-button" onClick={() => { setConfirmed(true); setNotice('Medicine confirmed. Check the label and prescription before taking any action.') }}><Check /> Yes</button></div>}
              {matchedMedicine && confirmed && <div className="pp-refill-confirm"><p>Medicine confirmed. Would you like to request a refill?</p><button className="pp-action-primary" onClick={startRefill}>Request refill</button></div>}
            </section>}

            {isPatient && <section className="pp-call-family"><div><strong>Need help from your care team?</strong><span>Call a linked caregiver or pharmacist directly.</span></div><div className="pp-form-split">{careTeam.filter((member) => member.phone).map((member) => <a key={member.id} href={`tel:${normalizePhone(member.phone)}`}><Phone /> Call {member.name.split(' ')[0]}</a>)}{!careTeam.some((member) => member.phone) && <button onClick={() => setNotice('Ask a linked caregiver or pharmacist to add their phone number before calling.')}>Phone not added</button>}</div></section>}

            <div className="pp-panels-grid">
              <section className="pp-card" aria-labelledby="medicine-heading"><div className="pp-card-heading"><div><p className="pp-eyebrow">YOUR ROUTINE</p><h2 id="medicine-heading">Medicines <span>{patient.medicines.length}</span></h2></div>{canManage && <button className="pp-icon-action" aria-label={showMedicineForm ? 'Close medicine form' : 'Add medicine'} onClick={() => { setShowMedicineForm((open) => !open); setEditingMedicineId(''); setMedicineDraft({ name: '', cue: '', dose: '', schedule: '', nicknames: '', photo: '' }) }} aria-expanded={showMedicineForm}><Plus /></button>}</div>
                {patient.medicines.length === 0 && <p className="pp-empty-copy">No medicines added yet. A caregiver or pharmacist can add a prescription record.</p>}
                <div className="pp-medicine-list">{patient.medicines.map((medicine) => <article className="pp-medicine-item" key={medicine.id}><div className="pp-medicine-icon"><Pill /></div><div className="pp-medicine-copy"><strong>{medicine.name} · {medicine.dose}</strong><span>{medicine.cue} · {medicine.schedule}</span>{medicine.nicknames && <small>Also called: {medicine.nicknames}</small>}{medicine.photo && <img className="pp-strip-photo" src={medicine.photo} alt={`${medicine.name} medicine strip`} />}{medicine.verifiedBy ? <small className="pp-verified"><ShieldCheck /> Verified by {medicine.verifiedBy}</small> : <small className="pp-unverified">Not yet verified against a prescription</small>}</div>{profile.role === 'caregiver' && <button className="pp-verify-button" onClick={() => { setEditingMedicineId(medicine.id); setMedicineDraft({ name: medicine.name, cue: medicine.cue, dose: medicine.dose, schedule: medicine.schedule, nicknames: medicine.nicknames, photo: medicine.photo }); setShowMedicineForm(true) }}>Edit</button>}{canManage && !medicine.verifiedBy && <button className="pp-verify-button" onClick={() => props.onVerifyMedicine(patient.id, medicine.id)}>Verify</button>}</article>)}</div>
                {showMedicineForm && canManage && <form className="pp-compact-form pp-medicine-form" onSubmit={saveMedicine}><label>Medicine name<input required value={medicineDraft.name} onChange={(event) => setMedicineDraft({ ...medicineDraft, name: event.target.value })} /></label><label>Familiar name<input required value={medicineDraft.cue} onChange={(event) => setMedicineDraft({ ...medicineDraft, cue: event.target.value })} placeholder="e.g. Morning BP tablet" /></label><div className="pp-form-split"><label>Strength<input required value={medicineDraft.dose} onChange={(event) => setMedicineDraft({ ...medicineDraft, dose: event.target.value })} placeholder="e.g. 5 mg" /></label><label>Schedule<input required value={medicineDraft.schedule} onChange={(event) => setMedicineDraft({ ...medicineDraft, schedule: event.target.value })} placeholder="Morning · with food" /></label></div><label>Spoken nicknames<input value={medicineDraft.nicknames} onChange={(event) => setMedicineDraft({ ...medicineDraft, nicknames: event.target.value })} placeholder="Comma-separated names" /></label><label>Medicine strip photo<input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => setMedicineDraft((current) => ({ ...current, photo: String(reader.result || '') })); reader.readAsDataURL(file) }} /></label><p className="pp-form-note">Adding a photo does not verify a medicine. Check every entry against its prescription.</p><button className="pp-action-primary" type="submit">{editingMedicineId ? 'Save changes' : 'Save medicine'}</button></form>}
              </section>

              <section className="pp-card pp-circle-card" aria-labelledby="circle-heading"><div className="pp-card-heading"><div><p className="pp-eyebrow">HERE FOR YOU</p><h2 id="circle-heading">Care circle</h2></div>{canManage && <button className="pp-icon-action" aria-label="Share patient with a care-team member" onClick={() => setShowShareForm((open) => !open)} aria-expanded={showShareForm}><UserRoundPlus /></button>}</div>
                {careTeam.length ? careTeam.map((caregiver) => <div className="pp-caregiver-row" key={caregiver.id}><span className="pp-caregiver-avatar">{caregiver.name.charAt(0)}</span><div><strong>{caregiver.name}</strong><small>{caregiver.id === profile.id ? `You · ${caregiver.role === 'pharmacist' ? 'Pharmacist' : 'Caregiver'}` : caregiver.role === 'pharmacist' ? 'Pharmacist' : 'Caregiver'}</small><small>{caregiver.phone ? maskPhone(caregiver.phone) : 'Phone not added'}</small></div>{caregiver.phone && <a className="pp-call-button" aria-label={`Call ${caregiver.name}`} href={`tel:${normalizePhone(caregiver.phone)}`}><Phone /></a>}</div>) : <p className="pp-empty-copy">No care-team members linked to this patient yet.</p>}
                {showShareForm && <form className="pp-compact-form" onSubmit={(event) => { event.preventDefault(); const error = props.onShareCaregiver(patient.id, shareDraft); setNotice(error || 'Care-team member linked to this patient.'); if (!error) { setShareDraft(''); setShowShareForm(false) } }}><label>Registered care-team phone<input type="tel" inputMode="tel" required value={shareDraft} onChange={(event) => setShareDraft(event.target.value)} placeholder="Enter their saved phone number" /></label><p className="pp-form-note">Only a registered caregiver or pharmacist can be linked to this patient.</p><button className="pp-action-primary" type="submit">Share patient</button></form>}
                {patient.phone && <a className="pp-call-patient" href={`tel:${normalizePhone(patient.phone)}`}><Phone /> Call {patient.name}</a>}
              </section>

              <section className="pp-card pp-refill-history" aria-labelledby="refill-history-heading"><div className="pp-card-heading"><div><p className="pp-eyebrow">REFILL REQUESTS</p><h2 id="refill-history-heading">Request history <span>{patientRefills.length}</span></h2></div></div>
                {!patientRefills.length ? <p className="pp-empty-copy">No refill requests yet for this patient.</p> : patientRefills.map((refill) => <article className="pp-refill-row" key={refill.id}><div><strong>{refill.medicineName}</strong><small>{new Date(refill.createdAt).toLocaleString()}</small><span className={`pp-status ${refill.status === 'Pending confirmation' ? 'pending' : ''}`}>{refill.status}</span><small>Demo notice prepared for every linked caregiver and pharmacist; no message was sent.</small></div>{canManage && refill.status === 'Pending confirmation' && <button className="pp-verify-button" onClick={() => props.onUpdateRefill(refill.id, 'Confirmed')}>Confirm</button>}</article>)}
                {patientRefills.length > 0 && careTeam.map((caregiver) => <div className="pp-sms-line" key={`notice-${caregiver.id}`}><span>Notice for {caregiver.name} ({caregiver.role}): {caregiver.phone ? maskPhone(caregiver.phone) : 'phone not added'} · simulated</span>{caregiver.phone && <a href={`tel:${normalizePhone(caregiver.phone)}`} aria-label={`Call ${caregiver.name}`}><Phone /> Call</a>}</div>)}
              </section>
            </div>
          </>}
          <footer className="pp-workspace-footer"><ShieldCheck /> Demo records are temporary. Confirm medicine details with a licensed professional. <button onClick={onSignOut}>Switch profile</button></footer>
        </section>
      </div>
    </main>
  )
}

type RecognitionResultEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
type SpeechRecognizer = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  onresult: ((event: RecognitionResultEvent) => void) | null
  start: () => void
}
