'use client'

import { useRef, useState } from 'react'
import { ArrowRight, Bell, Check, ChevronDown, Heart, Mic, Phone, Pill, Plus, ShieldCheck, UserRoundPlus, Users, Volume2, X } from 'lucide-react'
import type { MedicineCatalogEntry, MedicineDraft, PillPalMedicine, PillPalPatient, PillPalPatientLink, PillPalProfile, PillPalRefill } from '@/components/pillpal-types'
import { resolveMedicine } from '@/lib/medicine'
import { logger } from '@/lib/logger'
import { MedicinePhotoButton, PhotoLightbox, usePhotoLightbox } from '@/components/pillpal-photo'

type CreatePatientResult =
  | { status: 'created' | 'linked' }
  | { status: 'confirm-existing'; patientId: string; patientName: string }
  | { status: 'error'; message: string }

type WorkspaceProps = {
  profile: PillPalProfile
  profiles: PillPalProfile[]
  patients: PillPalPatient[]
  patientLinks: PillPalPatientLink[]
  catalog: MedicineCatalogEntry[]
  refills: PillPalRefill[]
  selectedPatientId: string
  onSelectPatient: (patientId: string) => void
  onSignOut: () => void
  onAddPatient: (patient: Omit<PillPalPatient, 'id' | 'medicines' | 'patientProfileId'>, confirmPatientId?: string) => CreatePatientResult
  onShareCaregiver: (patientId: string, phone: string) => string | null
  onSavePhone: (phone: string) => string | null
  onAddMedicine: (patientId: string, medicine: MedicineDraft) => void
  onUpdateMedicine: (patientId: string, medicineId: string, medicine: MedicineDraft) => void
  onVerifyMedicine: (patientId: string, medicineId: string) => void
  onCreateRefill: (patientId: string, medicine: PillPalMedicine) => void
  onUpdateRefill: (refillId: string, status: PillPalRefill['status']) => void
}

type VoiceStage =
  | { stage: 'idle' }
  | { stage: 'recording' }
  | { stage: 'transcribing' }
  | { stage: 'matching'; transcript: string }
  | { stage: 'heard'; transcript: string; heardAs: string; matchedMedicine: PillPalMedicine }
  | { stage: 'heard-multiple'; transcript: string; heardAs: string; candidates: PillPalMedicine[] }
  | { stage: 'no-match'; transcript: string; heardAs: string }
  | { stage: 'no-speech' }
  | { stage: 'error'; message: string }
  | { stage: 'confirmed'; matchedMedicine: PillPalMedicine }

const emptyMedicineDraft: MedicineDraft = { name: '', cue: '', dose: '', schedule: '', nicknames: '', photo: '' }
const MAX_RECORDING_MS = 12_000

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
const roleTitle = { patient: 'Patient view', caregiver: 'Caregiver view' }
const speechLocales: Record<string, string> = { English: 'en-IN', Hindi: 'hi-IN', Marathi: 'mr-IN', Tamil: 'ta-IN', Telugu: 'te-IN' }

export default function PillPalWorkspace(props: WorkspaceProps) {
  const { profile, profiles, patients, patientLinks, catalog, refills, selectedPatientId, onSelectPatient, onSignOut } = props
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
  const [medicineDraft, setMedicineDraft] = useState<MedicineDraft>(emptyMedicineDraft)
  const [voice, setVoice] = useState<VoiceStage>({ stage: 'idle' })
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const { lightbox, openLightbox, closeLightbox } = usePhotoLightbox()
  const visiblePatients = patients
  const patient = visiblePatients.find((item) => item.id === selectedPatientId) ?? visiblePatients[0]
  const verifiedMedicines = patient?.medicines.filter((medicine) => medicine.verifiedBy) ?? []
  const careTeam = patient ? patientLinks.filter((link) => link.patientId === patient.id).map((link) => profiles.find((item) => item.id === link.profileId)).filter((item): item is PillPalProfile => Boolean(item)) : []
  const patientRefills = refills.filter((item) => item.patientId === patient?.id)
  const isPatient = profile.role === 'patient'
  const canManage = profile.role === 'caregiver'

  function resetVoice() {
    setVoice({ stage: 'idle' })
  }

  function speak(message: string) {
    if (!('speechSynthesis' in window) || !patient) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(message)
    utterance.lang = speechLocales[patient.language] ?? 'en-IN'
    window.speechSynthesis.speak(utterance)
  }

  async function matchTranscript(transcript: string, language: string | null) {
    if (!patient) return
    setVoice({ stage: 'matching', transcript })
    try {
      const response = await fetch('/api/voice/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript,
          language,
          medicines: verifiedMedicines.map((medicine) => {
            const resolved = resolveMedicine(medicine, catalog)
            return { id: medicine.id, name: resolved.name, cue: medicine.cue, dose: resolved.dose, schedule: medicine.schedule, nicknames: medicine.nicknames }
          }),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        logger.warn('workspace.voice', 'Matching request failed', { status: response.status })
        setVoice({ stage: 'error', message: data.error || 'Could not check your medicines right now.' })
        return
      }
      if (data.outcome === 'match') {
        const medicine = verifiedMedicines.find((item) => item.id === data.medicineId)
        if (!medicine) { setVoice({ stage: 'no-match', transcript, heardAs: data.heardAs }); return }
        const resolved = resolveMedicine(medicine, catalog)
        logger.info('workspace.voice', 'Single confident match', { medicineId: medicine.id })
        setVoice({ stage: 'heard', transcript, heardAs: data.heardAs, matchedMedicine: medicine })
        speak(`${data.heardAs}. ${resolved.name}, ${resolved.dose}. Is this the medicine you mean?`)
        return
      }
      if (data.outcome === 'multiple') {
        const candidates = verifiedMedicines.filter((item) => data.candidateIds.includes(item.id))
        logger.info('workspace.voice', 'Multiple plausible matches', { candidateIds: data.candidateIds })
        setVoice({ stage: 'heard-multiple', transcript, heardAs: data.heardAs, candidates })
        speak(`I found more than one possible match for ${data.heardAs}. Please choose the right one.`)
        return
      }
      logger.info('workspace.voice', 'No match found', { heardAs: data.heardAs })
      setVoice({ stage: 'no-match', transcript, heardAs: data.heardAs })
    } catch (error) {
      logger.error('workspace.voice', 'Matching request threw', { message: (error as Error).message })
      setVoice({ stage: 'error', message: 'Connection problem. Check your internet and try again, or ask your caregiver for help.' })
    }
  }

  async function transcribeAndMatch(audio: Blob) {
    setVoice({ stage: 'transcribing' })
    try {
      const form = new FormData()
      form.append('audio', audio, 'speech.webm')
      const response = await fetch('/api/voice/transcribe', { method: 'POST', body: form })
      const data = await response.json()
      if (!response.ok) {
        logger.warn('workspace.voice', 'Transcription request failed', { status: response.status })
        setVoice({ stage: 'error', message: data.error || 'Could not understand the audio. Please try again.' })
        return
      }
      if (data.empty) {
        logger.info('workspace.voice', 'Transcription came back empty')
        setVoice({ stage: 'no-speech' })
        return
      }
      await matchTranscript(data.text, data.language)
    } catch (error) {
      logger.error('workspace.voice', 'Transcription request threw', { message: (error as Error).message })
      setVoice({ stage: 'error', message: 'Connection problem. Check your internet and try again, or ask your caregiver for help.' })
    }
  }

  async function startRecording() {
    logger.info('workspace.voice', 'Recording requested')
    setNotice('')
    setVoice({ stage: 'recording' })
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      const chunks: BlobPart[] = []
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data) }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
        void transcribeAndMatch(blob)
      }
      mediaRecorderRef.current = recorder
      recorder.start()
      window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop() }, MAX_RECORDING_MS)
    } catch (error) {
      logger.warn('workspace.voice', 'Microphone access failed', { message: (error as Error).message })
      setVoice({ stage: 'error', message: 'I couldn’t access the microphone. Check your browser’s microphone permission and try again, or ask your caregiver for help.' })
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop()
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
    if (editingMedicineId) {
      props.onUpdateMedicine(patient.id, editingMedicineId, medicineDraft)
      setNotice('Medicine details updated. Re-check them against the prescription.')
    } else {
      props.onAddMedicine(patient.id, medicineDraft)
      setNotice('Medicine added. Verify its details against the prescription before use.')
    }
    setEditingMedicineId('')
    setMedicineDraft(emptyMedicineDraft)
    setShowMedicineForm(false)
  }

  function startRefill(matchedMedicine: PillPalMedicine) {
    if (!patient) return
    props.onCreateRefill(patient.id, matchedMedicine)
    setNotice(`Refill request created. Demo notices prepared for ${careTeam.length} linked care-team member${careTeam.length === 1 ? '' : 's'}; no messages were sent.`)
    resetVoice()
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
          {visiblePatients.map((item) => <button key={item.id} className={`pp-person-choice ${item.id === patient?.id ? 'selected' : ''}`} onClick={() => { onSelectPatient(item.id); resetVoice(); setNotice('') }}><span className="pp-person-initial">{item.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span><strong>{item.name}</strong><small>{item.language} · {item.medicines.length} medicines</small></span><ArrowRight /></button>)}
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
          <div className="pp-topline"><span>{roleTitle[profile.role]} <span aria-hidden="true">/</span> {patient?.name ?? 'Choose a patient'}</span><div>{isPatient && <label className="pp-patient-picker"><span className="sr-only">Choose patient profile</span><select aria-label="Choose patient profile" value={patient?.id ?? ''} onChange={(event) => { onSelectPatient(event.target.value); resetVoice(); setNotice('') }}>{visiblePatients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown /></label>}<button aria-label="Notifications" onClick={() => setNotice('You’re all caught up. Refill alerts are demo-only.')}><Bell /></button><button onClick={() => setShowPhoneForm((open) => !open)}><Phone /> {profile.phone ? 'My phone' : 'Add my phone'}</button></div></div>
          {showPhoneForm && <form className="pp-inline-phone" onSubmit={(event) => { event.preventDefault(); const error = props.onSavePhone(phoneDraft); if (error) setNotice(error); else { setShowPhoneForm(false); setNotice('Phone number saved in this demo session.') } }}><label htmlFor="own-phone">Your phone number</label><input id="own-phone" type="tel" inputMode="tel" value={phoneDraft} onChange={(event) => setPhoneDraft(event.target.value)} placeholder="10 digits or +91…" /><button type="submit">Save number</button></form>}
          {notice && <p className="pp-workspace-notice" role="status">{notice}</p>}

          {!patient ? <div className="pp-empty-panel"><Users /><h1>No patient selected</h1><p>Choose a patient profile to see medicines and care contacts.</p>{canManage && <a className="pp-empty-action" href="#care-list" onClick={() => setShowPatientForm(true)}>Add your first patient</a>}</div> : <>
            <div className="pp-patient-heading"><div><p className="pp-eyebrow">{isPatient ? 'YOUR MEDICINES AND CARE CIRCLE' : 'PATIENT PROFILE'}</p><h1>{isPatient ? `Hello, ${patient.name.split(' ')[0]}` : patient.name} <span>{patient.language}</span></h1><p>{isPatient ? 'Your medicines and the people here to help.' : `${patient.medicines.length} medicines · ${careTeam.length} linked care-team member${careTeam.length === 1 ? '' : 's'}`}</p></div><span className="pp-demo-badge">DEMO DATA</span></div>

            {isPatient && <section className="pp-voice-panel" aria-labelledby="voice-heading">
              <div><span className="pp-voice-label"><span /> YOUR VOICE ASSISTANT</span><h2 id="voice-heading">How can I help today?</h2><p>Say a medicine name or a familiar nickname.</p></div>
              <button
                className={`pp-voice-button ${voice.stage === 'recording' ? 'listening' : ''}`}
                onClick={voice.stage === 'recording' ? stopRecording : startRecording}
                aria-label={voice.stage === 'recording' ? 'Stop recording' : 'Start voice matching'}
              ><Mic /></button>

              {voice.stage === 'idle' && <button className="pp-sample-phrase" onClick={() => { const sample = verifiedMedicines[0]; if (!sample) { setNotice('No verified medicines yet to try a sample with.'); return } const resolved = resolveMedicine(sample, catalog); matchTranscript(sample.nicknames.split(',')[0] || resolved.name, null) }}><Volume2 /> Try a sample: “My {verifiedMedicines[0]?.cue || 'medicine'} is running low”</button>}
              {voice.stage === 'recording' && <p className="pp-workspace-notice" role="status">Listening… tap the microphone again to stop.</p>}
              {(voice.stage === 'transcribing' || voice.stage === 'matching') && <p className="pp-workspace-notice" role="status">{voice.stage === 'transcribing' ? 'Listening to what you said…' : 'Checking your medicines…'}</p>}
              {voice.stage === 'no-speech' && <p className="pp-workspace-notice" role="status">I didn’t hear anything. Please try again, speak a little louder, or move somewhere quieter.</p>}
              {voice.stage === 'error' && <p className="pp-workspace-notice" role="status">{voice.message}</p>}
              {voice.stage === 'no-match' && <p className="pp-workspace-notice" role="status">I heard: “{voice.transcript}” — I couldn’t match that to one of your verified medicines. Try again, or call your care team below.</p>}

              {(voice.stage === 'heard' || voice.stage === 'heard-multiple') && <p className="pp-transcript-preview">I heard: “{voice.transcript}” — sounds like <strong>{voice.heardAs}</strong></p>}

              {voice.stage === 'heard' && (() => { const resolved = resolveMedicine(voice.matchedMedicine, catalog); return <div className="pp-match-card"><div><Pill /><span><small>I heard you ask about</small><strong>{voice.matchedMedicine.cue}</strong><small>{resolved.name} · {resolved.dose}</small></span>{resolved.photo && <MedicinePhotoButton className="pp-strip-photo" src={resolved.photo} alt={`${resolved.name} medicine strip`} onOpen={openLightbox} />}</div><button aria-label="No, this is not the right medicine" onClick={() => { resetVoice(); setNotice('No problem. I won’t request a refill.') }}><X /> No</button><button className="pp-yes-button" onClick={() => { const medicine = voice.stage === 'heard' ? voice.matchedMedicine : null; if (medicine) { setVoice({ stage: 'confirmed', matchedMedicine: medicine }); setNotice('Medicine confirmed. Check the label and prescription before taking any action.') } }}><Check /> Yes</button></div> })()}

              {voice.stage === 'heard-multiple' && <div className="pp-candidate-list">{voice.candidates.map((candidate) => { const resolved = resolveMedicine(candidate, catalog); return <div key={candidate.id} className="pp-candidate-item">{resolved.photo && <MedicinePhotoButton className="pp-strip-photo" src={resolved.photo} alt={`${resolved.name} medicine strip`} onOpen={openLightbox} />}<button className="pp-candidate-select" onClick={() => { speak(`${candidate.cue}. ${resolved.name}, ${resolved.dose}. Is this the medicine you mean?`); setVoice({ stage: 'heard', transcript: voice.transcript, heardAs: candidate.cue, matchedMedicine: candidate }) }}><strong>{candidate.cue}</strong><small>{resolved.name} · {resolved.dose}</small></button></div> })}</div>}

              {voice.stage === 'confirmed' && <div className="pp-refill-confirm"><p>Medicine confirmed. Would you like to request a refill?</p><button className="pp-action-primary" onClick={() => startRefill(voice.matchedMedicine)}>Request refill</button></div>}
            </section>}

            {isPatient && <section className="pp-call-family"><div><strong>Need help from your care team?</strong><span>Call a linked caregiver directly.</span></div><div className="pp-form-split">{careTeam.filter((member) => member.phone).map((member) => <a key={member.id} href={`tel:${normalizePhone(member.phone)}`}><Phone /> Call {member.name.split(' ')[0]}</a>)}{!careTeam.some((member) => member.phone) && <button onClick={() => setNotice('Ask a linked caregiver to add their phone number before calling.')}>Phone not added</button>}</div></section>}

            <div className="pp-panels-grid">
              <section className="pp-card" aria-labelledby="medicine-heading"><div className="pp-card-heading"><div><p className="pp-eyebrow">YOUR ROUTINE</p><h2 id="medicine-heading">Medicines <span>{patient.medicines.length}</span></h2></div>{canManage && <button className="pp-icon-action" aria-label={showMedicineForm ? 'Close medicine form' : 'Add medicine'} onClick={() => { setShowMedicineForm((open) => !open); setEditingMedicineId(''); setMedicineDraft(emptyMedicineDraft) }} aria-expanded={showMedicineForm}><Plus /></button>}</div>
                {patient.medicines.length === 0 && <p className="pp-empty-copy">No medicines added yet. A caregiver can add a prescription record.</p>}
                <div className="pp-medicine-list">{patient.medicines.map((medicine) => { const resolved = resolveMedicine(medicine, catalog); return <article className="pp-medicine-item" key={medicine.id}><div className="pp-medicine-icon"><Pill /></div><div className="pp-medicine-copy"><strong>{resolved.name} · {resolved.dose}</strong><span>{medicine.cue} · {medicine.schedule}</span>{medicine.nicknames && <small>Also called: {medicine.nicknames}</small>}{resolved.photo && <MedicinePhotoButton className="pp-strip-photo" src={resolved.photo} alt={`${resolved.name} medicine strip`} onOpen={openLightbox} />}{medicine.verifiedBy ? <small className="pp-verified"><ShieldCheck /> Verified by {medicine.verifiedBy}</small> : <small className="pp-unverified">Not yet verified against a prescription</small>}</div>{profile.role === 'caregiver' && <button className="pp-verify-button" onClick={() => { setEditingMedicineId(medicine.id); setMedicineDraft({ name: resolved.name, cue: medicine.cue, dose: resolved.dose, schedule: medicine.schedule, nicknames: medicine.nicknames, photo: resolved.photo }); setShowMedicineForm(true) }}>Edit</button>}{canManage && !medicine.verifiedBy && <button className="pp-verify-button" onClick={() => props.onVerifyMedicine(patient.id, medicine.id)}>Verify</button>}</article> })}</div>
                {showMedicineForm && canManage && <form className="pp-compact-form pp-medicine-form" onSubmit={saveMedicine}><label>Medicine name<input required value={medicineDraft.name} onChange={(event) => setMedicineDraft({ ...medicineDraft, name: event.target.value })} /></label><label>Familiar name<input required value={medicineDraft.cue} onChange={(event) => setMedicineDraft({ ...medicineDraft, cue: event.target.value })} placeholder="e.g. Morning BP tablet" /></label><div className="pp-form-split"><label>Strength<input required value={medicineDraft.dose} onChange={(event) => setMedicineDraft({ ...medicineDraft, dose: event.target.value })} placeholder="e.g. 5 mg" /></label><label>Schedule<input required value={medicineDraft.schedule} onChange={(event) => setMedicineDraft({ ...medicineDraft, schedule: event.target.value })} placeholder="Morning · with food" /></label></div><label>Spoken nicknames<input value={medicineDraft.nicknames} onChange={(event) => setMedicineDraft({ ...medicineDraft, nicknames: event.target.value })} placeholder="Comma-separated names" /></label><label>Medicine strip photo<input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => setMedicineDraft((current) => ({ ...current, photo: String(reader.result || '') })); reader.readAsDataURL(file) }} /></label>{medicineDraft.photo && <MedicinePhotoButton className="pp-strip-photo" src={medicineDraft.photo} alt="Selected medicine strip preview" onOpen={openLightbox} />}<p className="pp-form-note">Adding a photo does not verify a medicine. Check every entry against its prescription. Medicines with the same name and strength share one catalog entry and photo across patients.</p><button className="pp-action-primary" type="submit">{editingMedicineId ? 'Save changes' : 'Save medicine'}</button></form>}
              </section>

              {isPatient ? <section className="pp-card pp-circle-card" aria-labelledby="circle-heading"><div className="pp-card-heading"><div><p className="pp-eyebrow">HERE FOR YOU</p><h2 id="circle-heading">Care circle</h2></div></div>
                {careTeam.length ? careTeam.map((caregiver) => <div className="pp-caregiver-row" key={caregiver.id}><span className="pp-caregiver-avatar">{caregiver.name.charAt(0)}</span><div><strong>{caregiver.name}</strong><small>Caregiver</small><small>{caregiver.phone ? maskPhone(caregiver.phone) : 'Phone not added'}</small></div>{caregiver.phone && <a className="pp-call-button" aria-label={`Call ${caregiver.name}`} href={`tel:${normalizePhone(caregiver.phone)}`}><Phone /></a>}</div>) : <p className="pp-empty-copy">No care-team members linked to this patient yet.</p>}
              </section> : <section className="pp-card" aria-labelledby="reach-patient-heading"><div className="pp-card-heading"><div><p className="pp-eyebrow">PATIENT CONTACT</p><h2 id="reach-patient-heading">Reach {patient.name.split(' ')[0]}</h2></div><button className="pp-icon-action" aria-label={showShareForm ? 'Close share form' : 'Share patient with a care-team member'} onClick={() => setShowShareForm((open) => !open)} aria-expanded={showShareForm}><UserRoundPlus /></button></div>
                {patient.phone ? <a className="pp-call-patient" href={`tel:${normalizePhone(patient.phone)}`}><Phone /> Call {patient.name}</a> : <p className="pp-empty-copy">Patient phone not added yet.</p>}
                {showShareForm && <form className="pp-compact-form" onSubmit={(event) => { event.preventDefault(); const error = props.onShareCaregiver(patient.id, shareDraft); setNotice(error || 'Care-team member linked to this patient.'); if (!error) { setShareDraft(''); setShowShareForm(false) } }}><label>Registered care-team phone<input type="tel" inputMode="tel" required value={shareDraft} onChange={(event) => setShareDraft(event.target.value)} placeholder="Enter their saved phone number" /></label><p className="pp-form-note">Only a registered caregiver can be linked to this patient. A caregiver can only be linked to one patient.</p><button className="pp-action-primary" type="submit">Share patient</button></form>}
              </section>}

              <section className="pp-card pp-refill-history" aria-labelledby="refill-history-heading"><div className="pp-card-heading"><div><p className="pp-eyebrow">REFILL REQUESTS</p><h2 id="refill-history-heading">Request history <span>{patientRefills.length}</span></h2></div></div>
                {!patientRefills.length ? <p className="pp-empty-copy">No refill requests yet for this patient.</p> : patientRefills.map((refill) => <article className="pp-refill-row" key={refill.id}><div><strong>{refill.medicineName}</strong><small>{new Date(refill.createdAt).toLocaleString()}</small><span className={`pp-status ${refill.status === 'Pending confirmation' ? 'pending' : ''}`}>{refill.status}</span><small>Demo notice prepared for every linked caregiver; no message was sent.</small></div>{canManage && refill.status === 'Pending confirmation' && <button className="pp-verify-button" onClick={() => props.onUpdateRefill(refill.id, 'Confirmed')}>Confirm</button>}</article>)}
                {patientRefills.length > 0 && (isPatient
                  ? careTeam.map((caregiver) => <div className="pp-sms-line" key={`notice-${caregiver.id}`}><span>Notice for {caregiver.name} ({caregiver.role}): {caregiver.phone ? maskPhone(caregiver.phone) : 'phone not added'} · simulated</span>{caregiver.phone && <a href={`tel:${normalizePhone(caregiver.phone)}`} aria-label={`Call ${caregiver.name}`}><Phone /> Call</a>}</div>)
                  : <div className="pp-sms-line"><span>Simulated notices prepared for {careTeam.length} linked care-team member{careTeam.length === 1 ? '' : 's'}; no messages were sent.</span></div>)}
              </section>
            </div>
          </>}
          <footer className="pp-workspace-footer"><ShieldCheck /> Demo records are temporary. Confirm medicine details with a licensed professional. <button onClick={onSignOut}>Switch profile</button></footer>
        </section>
      </div>
      <PhotoLightbox lightbox={lightbox} onClose={closeLightbox} />
    </main>
  )
}
