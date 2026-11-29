'use client'

import { Heart, Pill, ShieldCheck } from 'lucide-react'

export type PillPalRole = 'patient' | 'caregiver'

type PillPalRoleSelectProps = {
  onSelect: (role: PillPalRole) => void
}

export default function PillPalRoleSelect({ onSelect }: PillPalRoleSelectProps) {
  return (
    <main className="pp-role-gate">
      <section className="pp-role-panel" aria-labelledby="role-title">
        <a className="pp-brand pp-role-brand" href="#home" aria-label="PillPal home">
          <span className="pp-brand-icon"><Heart size={19} fill="currentColor" /></span>
          <span>PillPal<small>CARE, WITH A VOICE</small></span>
        </a>
        <p className="pp-eyebrow">A CALMER WAY TO CARE</p>
        <h1 id="role-title">Who&apos;s using PillPal today?</h1>
        <p className="pp-role-description">Choose the view that feels right. You can switch between them anytime.</p>
        <div className="pp-role-options">
          <button className="pp-role-option" onClick={() => onSelect('patient')}>
            <span className="pp-role-icon patient"><Pill size={20} /></span>
            <span className="pp-role-copy"><strong>Patient view</strong><small>See medicines and care contacts</small></span>
            <span className="pp-role-arrow" aria-hidden="true">→</span>
          </button>
          <button className="pp-role-option" onClick={() => onSelect('caregiver')}>
            <span className="pp-role-icon caregiver"><ShieldCheck size={20} /></span>
            <span className="pp-role-copy"><strong>Caregiver view</strong><small>Add medicines and view care contacts</small></span>
            <span className="pp-role-arrow" aria-hidden="true">→</span>
          </button>
        </div>
        <p className="pp-role-demo">Preview mode only. This prototype has no accounts or passwords, and changes are not saved after leaving.</p>
      </section>
    </main>
  )
}
