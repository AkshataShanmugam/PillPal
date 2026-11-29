'use client'

import { useState } from 'react'
import { ArrowRight, Heart, Pill, ShieldCheck, UserRoundPlus } from 'lucide-react'
import type { PillPalProfile, PillPalRole } from '@/components/pillpal-types'

type EntryProps = {
  profiles: PillPalProfile[]
  onChooseDemo: (profileId: string) => void
  onSignIn: (phone: string) => string | null
  onRegister: (profile: Omit<PillPalProfile, 'id'>) => string | null
}

const roleLabels: Record<PillPalRole, string> = { patient: 'Patient', caregiver: 'Caregiver', pharmacist: 'Pharmacist' }

export default function PillPalEntry({ profiles, onChooseDemo, onSignIn, onRegister }: EntryProps) {
  const [mode, setMode] = useState<'welcome' | 'signin' | 'register'>('welcome')
  const [role, setRole] = useState<PillPalRole>('caregiver')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const message = mode === 'register'
      ? onRegister({ name: name.trim(), phone, role })
      : onSignIn(phone)
    if (message) setError(message)
  }

  return (
    <main className="pp-entry-page">
      <section className="pp-entry-card" aria-labelledby="entry-title">
        <a className="pp-brand pp-entry-brand" href="#home" aria-label="PillPal home"><span className="pp-brand-icon"><Heart size={19} fill="currentColor" /></span><span>PillPal<small>CARE, WITH A VOICE</small></span></a>
        <p className="pp-eyebrow">A CALMER WAY TO CARE</p>
        <h1 id="entry-title">{mode === 'register' ? 'Create your demo profile' : mode === 'signin' ? 'Welcome back' : 'Who’s using PillPal today?'}</h1>
        <p className="pp-entry-description">{mode === 'welcome' ? 'Choose a sample profile or use a phone number to try the demo.' : mode === 'signin' ? 'Enter the phone number registered in this demo session.' : 'Your profile is available in this browser session only.'}</p>

        {mode === 'welcome' && <>
          <div className="pp-demo-profiles" aria-label="Sample roles">
            {(['patient', 'caregiver', 'pharmacist'] as const).map((sampleRole) => {
              const profile = profiles.find((item) => item.role === sampleRole)
              if (!profile) return null
              return <button className="pp-demo-profile" key={profile.id} onClick={() => onChooseDemo(profile.id)}>
                <span className={`pp-demo-profile-icon ${profile.role}`}>{profile.role === 'patient' ? <Pill /> : profile.role === 'pharmacist' ? <Pill /> : <ShieldCheck />}</span>
                <span><strong>{roleLabels[profile.role]} sample</strong><small>Open demo view</small></span><ArrowRight aria-hidden="true" />
              </button>
            })}
          </div>
          <button className="pp-entry-secondary" onClick={() => { setMode('signin'); setError('') }}>Sign in with phone</button>
          <button className="pp-entry-primary" onClick={() => { setMode('register'); setError('') }}><UserRoundPlus /> Register a profile</button>
        </>}

        {mode !== 'welcome' && <form className="pp-entry-form" onSubmit={submit}>
          {mode === 'register' && <>
            <label>Name<input autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" /></label>
            <label>Role<select value={role} onChange={(event) => setRole(event.target.value as PillPalRole)}><option value="caregiver">Caregiver</option><option value="pharmacist">Pharmacist</option><option value="patient">Patient</option></select></label>
          </>}
          <label>Phone number<input type="tel" inputMode="tel" autoComplete="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="10 digits or +91…" /></label>
          <p className="pp-entry-hint">Use a number you have permission to use. Numbers are normalized to +91 format.</p>
          {error && <p className="pp-entry-error" role="alert">{error}</p>}
          <button type="submit" className="pp-entry-primary">{mode === 'register' ? 'Create profile' : 'Continue'} <ArrowRight /></button>
          <button type="button" className="pp-entry-secondary" onClick={() => { setMode('welcome'); setError('') }}>Back to sample profiles</button>
        </form>}
        <p className="pp-demo-disclaimer">Demo only: profiles and changes reset when this page is reloaded. Phone lookup is not authentication—there is no OTP or account security. No SMS or calls are sent automatically.</p>
      </section>
    </main>
  )
}
