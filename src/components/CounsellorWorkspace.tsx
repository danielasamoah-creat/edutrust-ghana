import React, {useCallback, useEffect, useState} from 'react';
import {Calendar, Clock, LogOut, Plus, Shield, Trash2, UserCheck, type LucideIcon} from 'lucide-react';
import {
  COUNSELLING_CATEGORIES,
  GUARDIAN_VERIFICATION_METHODS,
  type AuthUser,
  type CounsellorAvailability,
  type CounsellorPublic,
  type CounsellingBooking,
} from '../types';
import {authFetch} from '../utils/authSession';

interface CounsellorWorkspaceProps {
  user: AuthUser;
  onLogout: () => void;
  onRefreshUser?: () => void;
}

export const CounsellorWorkspace: React.FC<CounsellorWorkspaceProps> = ({
  user,
  onLogout,
  onRefreshUser,
}) => {
  const [tab, setTab] = useState<'bookings' | 'availability' | 'profile' | 'security'>('bookings');
  const [notice, setNotice] = useState<{ok: boolean; msg: string} | null>(null);

  const [profile, setProfile] = useState<CounsellorPublic | null>(null);
  const [displayName, setDisplayName] = useState(user.full_name);
  const [titleCreds, setTitleCreds] = useState('');
  const [specialtiesText, setSpecialtiesText] = useState('');
  const [selectedCats, setSelectedCats] = useState<string[]>(['Career Guidance', 'SHS Selection Counselling']);
  const [selectedModes, setSelectedModes] = useState<string[]>(['Telephone', 'Online']);
  const [bio, setBio] = useState('');

  const [slots, setSlots] = useState<CounsellorAvailability[]>([]);
  const [newSlot, setNewSlot] = useState({
    available_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    start_time: '09:00',
    end_time: '10:00',
    mode: 'Both' as 'Telephone' | 'Online' | 'Both',
  });

  const [bookings, setBookings] = useState<CounsellingBooking[]>([]);
  const [profileStatus, setProfileStatus] = useState<string>('Pending');
  const [accraNow, setAccraNow] = useState<{date: string; time: string} | null>(null);
  const [bookingNotesDraft, setBookingNotesDraft] = useState<Record<number, string>>({});
  const [bookingResponseDraft, setBookingResponseDraft] = useState<Record<number, string>>({});
  const [guardianVerifiedDraft, setGuardianVerifiedDraft] = useState<Record<number, boolean>>({});
  const [guardianMethodDraft, setGuardianMethodDraft] = useState<Record<number, string>>({});
  const [guardianVerificationNotesDraft, setGuardianVerificationNotesDraft] = useState<Record<number, string>>({});
  const [safeguardingFlagDraft, setSafeguardingFlagDraft] = useState<Record<number, boolean>>({});
  const [safeguardingNotesDraft, setSafeguardingNotesDraft] = useState<Record<number, string>>({});
  const [rescheduleDrafts, setRescheduleDrafts] = useState<Record<number, {availability_id: string; reason: string}>>({});
  const [bookingStatusFilter, setBookingStatusFilter] = useState('All');

  // Password & MFA state
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [mfaSetup, setMfaSetup] = useState<{secret: string; otpauthUrl: string} | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSetupPwd, setMfaSetupPwd] = useState('');
  const [mfaDisablePwd, setMfaDisablePwd] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [delPwd, setDelPwd] = useState('');
  const [delMfaCode, setDelMfaCode] = useState('');
  const [delText, setDelText] = useState('');

  const flash = useCallback((ok: boolean, msg: string) => {
    setNotice({ok, msg});
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [pRes, aRes, bRes] = await Promise.all([
        authFetch('/api/counsellor/profile'),
        authFetch('/api/counsellor/availability'),
        authFetch('/api/counsellor/bookings'),
      ]);
      if (pRes.ok) {
        const pd = await pRes.json();
        if (pd.profile) {
          setProfile(pd.profile);
          setProfileStatus(pd.profile.status || 'Pending');
          setDisplayName(pd.profile.display_name || user.full_name);
          setTitleCreds(pd.profile.title_credentials || '');
          setSpecialtiesText((pd.profile.specialties || []).join(', '));
          setSelectedCats(pd.profile.categories || []);
          setSelectedModes(pd.profile.modes || ['Telephone', 'Online']);
          setBio(pd.profile.bio || '');
        } else {
          setProfileStatus('Missing');
        }
      }
      if (aRes.ok) {
        const ad = await aRes.json();
        setSlots(ad.slots || []);
      }
      if (bRes.ok) {
        const bd = await bRes.json();
        const rows: CounsellingBooking[] = bd.bookings || [];
        setBookings(rows);
        if (bd.profileStatus) setProfileStatus(bd.profileStatus);
        if (bd.accraNow) setAccraNow(bd.accraNow);
        setBookingNotesDraft(
          Object.fromEntries(rows.map((b) => [b.id, b.private_notes || '']))
        );
        setBookingResponseDraft(
          Object.fromEntries(rows.map((b) => [b.id, b.counsellor_response || '']))
        );
        setGuardianVerifiedDraft(
          Object.fromEntries(rows.map((b) => [b.id, Number(b.guardian_verified) === 1]))
        );
        setGuardianMethodDraft(
          Object.fromEntries(rows.map((b) => [b.id, b.guardian_verification_method || '']))
        );
        setGuardianVerificationNotesDraft(
          Object.fromEntries(rows.map((b) => [b.id, b.guardian_verification_notes || '']))
        );
        setSafeguardingFlagDraft(
          Object.fromEntries(rows.map((b) => [b.id, Number(b.safeguarding_flag) === 1]))
        );
        setSafeguardingNotesDraft(
          Object.fromEntries(rows.map((b) => [b.id, b.safeguarding_notes || '']))
        );
      }
    } catch {
      // ignore offline
    }
  }, [user.full_name]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/counsellor/profile', {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          display_name: displayName,
          title_credentials: titleCreds,
          specialties: specialtiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          categories: selectedCats,
          modes: selectedModes.length > 0 ? selectedModes : ['Telephone', 'Online'],
          bio,
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not save counsellor profile.');
      flash(true, 'Counsellor profile saved.');
      loadWorkspaceData();
    } catch {
      flash(false, 'Network error saving counsellor profile.');
    }
  };

  const addAvailabilitySlot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/counsellor/availability', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(newSlot),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not add availability slot.');
      flash(true, 'Availability slot added.');
      loadWorkspaceData();
    } catch {
      flash(false, 'Network error adding availability slot.');
    }
  };

  const deleteSlot = async (id: number) => {
    try {
      const res = await authFetch(`/api/counsellor/availability/${id}`, {method: 'DELETE'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not delete slot.');
      flash(true, 'Availability slot removed.');
      loadWorkspaceData();
    } catch {
      flash(false, 'Network error deleting slot.');
    }
  };

  const updateBooking = async (
    id: number,
    status?: CounsellingBooking['status'],
    rescheduleSlotId?: number,
    rescheduleReason?: string
  ) => {
    try {
      const targetSlot = rescheduleSlotId ? slots.find((s) => s.id === rescheduleSlotId) : undefined;
      const res = await authFetch(`/api/counsellor/bookings/${id}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          ...(status ? {status} : {}),
          ...(targetSlot
            ? {
                availability_id: targetSlot.id,
                appointment_date: targetSlot.available_date,
                appointment_time: targetSlot.start_time,
                reschedule_reason: rescheduleReason || 'Rescheduled by assigned counsellor',
              }
            : {}),
          private_notes: bookingNotesDraft[id] ?? '',
          counsellor_response: bookingResponseDraft[id] ?? '',
          guardian_verified: guardianVerifiedDraft[id] ?? false,
          guardian_verification_method: guardianMethodDraft[id] ?? '',
          guardian_verification_notes: guardianVerificationNotesDraft[id] ?? '',
          safeguarding_flag: safeguardingFlagDraft[id] ?? false,
          safeguarding_notes: safeguardingNotesDraft[id] ?? '',
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update booking.');
      flash(
        true,
        targetSlot
          ? `Booking rescheduled to ${targetSlot.available_date} at ${targetSlot.start_time} (Africa/Accra).`
          : status
            ? `Booking updated (${status}), response and private notes saved.`
            : 'Student response and private session notes saved.'
      );
      setRescheduleDrafts((prev) => {
        const next = {...prev};
        delete next[id];
        return next;
      });
      loadWorkspaceData();
    } catch {
      flash(false, 'Network error updating booking.');
    }
  };

  const filteredBookings = bookings.filter(
    (b) => bookingStatusFilter === 'All' || b.status === bookingStatusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] p-5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
            alt="EduTrust Ghana"
            className="h-12 w-12 shrink-0 rounded-xl border border-[#D4AF37]/70 bg-white p-0.5 object-contain shadow-sm"
          />
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-white/85">
              <Shield className="h-4 w-4" />
              <span>COUNSELLOR WORKSPACE · {user.email}</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-white">
              Guidance Counsellor Portal &amp; Confidential Sessions
            </h1>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="h-4 w-4" /> Sign Out
        </button>
      </div>

      {profileStatus !== 'Approved' && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <strong>Account Verification Status: {profileStatus}.</strong> Public users can only see your profile and assign bookings to you after an EduTrust Ghana Administrator reviews and marks your counsellor account <strong>Approved</strong>. Keep your credentials and bio up to date under Counsellor Profile.
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E0E0E1] bg-white p-1.5">
        {(
          [
            ['bookings', `My Bookings (${bookings.length})`, Calendar],
            ['availability', `Availability Slots (${slots.length})`, Clock],
            ['profile', 'Counsellor Profile', UserCheck],
            ['security', 'Account Security & MFA', Shield],
          ] as ReadonlyArray<readonly ['bookings' | 'availability' | 'profile' | 'security', string, LucideIcon]>
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === id ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#424248] hover:bg-[#F2F2F2]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {notice && (
        <div
          className={`rounded-xl border p-3.5 text-sm ${
            notice.ok
              ? 'border-[#2B40B6]/30 bg-[#2B40B6]/10 text-[#0B0B60]'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {notice.msg}
        </div>
      )}

      {tab === 'bookings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs">
            <span className="text-[#424248]">
              Confidential <code className="font-mono">private_notes</code> saved here are strictly isolated to your counsellor account. All times use <strong>Ghana Local Time (Africa/Accra)</strong>{accraNow ? ` · Now: ${accraNow.date} ${accraNow.time}` : ''}.
            </span>
            <select
              value={bookingStatusFilter}
              onChange={(e) => setBookingStatusFilter(e.target.value)}
              className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Rescheduled">Rescheduled</option>
              <option value="Completed">Completed</option>
              <option value="Declined">Declined</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          {filteredBookings.length === 0 ? (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#5A5A62]">
              No counselling bookings assigned to your account yet.
            </div>
          ) : (
            filteredBookings.map((b) => {
              const isTerminal = ['Cancelled', 'Declined', 'Completed'].includes(b.status);
              const openSlotsForBooking = slots.filter((s) => {
                if (!s.is_active) return false;
                if (s.mode !== 'Both' && s.mode !== b.mode) return false;
                if (accraNow && (s.available_date < accraNow.date || (s.available_date === accraNow.date && s.start_time <= accraNow.time))) {
                  return false;
                }
                const occupiedByOther = bookings.some(
                  (other) =>
                    other.id !== b.id &&
                    !['Cancelled', 'Declined'].includes(other.status) &&
                    other.appointment_date === s.available_date &&
                    other.appointment_time === s.start_time
                );
                return !occupiedByOther;
              });
              const rDraft = rescheduleDrafts[b.id] || {availability_id: '', reason: ''};

              const hasMethodOrLegacy =
                Boolean(guardianMethodDraft[b.id]) ||
                (Number(b.guardian_verified) === 1 && Boolean(b.guardian_verification_method));
              const guardianOkForMinor =
                b.is_minor !== 1 ||
                (b.guardian_consent_given === 1 && (guardianVerifiedDraft[b.id] ?? false) && hasMethodOrLegacy);
              const normalizedStudentPhone = String(b.contact_phone || '').replace(/\D+/g, '');
              const normalizedGuardianPhone = String(b.guardian_phone || '').replace(/\D+/g, '');
              const phoneMatchesStudent =
                Boolean(normalizedStudentPhone) && normalizedStudentPhone === normalizedGuardianPhone;
              return (
                <div key={b.id} className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-[#0B0B60]">
                      {b.booking_ref} · {b.category}
                    </span>
                    <div className="flex items-center gap-2">
                      {(safeguardingFlagDraft[b.id] ?? Number(b.safeguarding_flag) === 1) && (
                        <span className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
                          SAFEGUARDING FLAGGED
                        </span>
                      )}
                      <span className="font-semibold text-[#2B40B6]">{b.status}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3 text-[#424248]">
                    <div>
                      <strong className="text-[#151515]">Client:</strong> {b.client_name} ({b.client_role})
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#2B40B6]" />
                      <span>
                        {b.appointment_date} at {b.appointment_time} ({b.mode} · Accra)
                      </span>
                    </div>
                    <div>
                      <strong className="text-[#151515]">Contact:</strong> {b.contact_phone}
                      {b.contact_email ? ` · ${b.contact_email}` : ''}
                    </div>
                    {b.is_minor === 1 && (
                      <div className="sm:col-span-3 rounded border border-amber-300 bg-amber-50 p-2.5 text-amber-950 space-y-2">
                        <div>
                          <strong>Minor (Under 18) · Guardian Consent Declared:</strong>{' '}
                          {b.guardian_consent_given ? 'Yes' : 'No'} ·{' '}
                          <strong>Counsellor Verification:</strong>{' '}
                          {guardianVerifiedDraft[b.id] ? 'Verified' : 'Pending Verification'} · Guardian:{' '}
                          {b.guardian_name || 'Not specified'} ({b.guardian_phone || 'No phone'})
                        </div>
                        {phoneMatchesStudent && (
                          <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-900">
                            Alert: Student phone and submitted Guardian phone are identical. Independently verify an adult parent/guardian is on the line or confirmed before approving.
                          </div>
                        )}
                        <label className="inline-flex items-center gap-2 font-semibold text-[#0B0B60] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={guardianVerifiedDraft[b.id] ?? false}
                            onChange={(e) =>
                              setGuardianVerifiedDraft({
                                ...guardianVerifiedDraft,
                                [b.id]: e.target.checked,
                              })
                            }
                          />
                          <span>
                            I have verified Parent/Guardian consent directly (required before Confirming or Completing minor sessions)
                          </span>
                        </label>
                        {(guardianVerifiedDraft[b.id] ?? false) && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <select
                              aria-label={`Guardian verification method for ${b.booking_ref}`}
                              value={guardianMethodDraft[b.id] ?? ''}
                              onChange={(e) =>
                                setGuardianMethodDraft({
                                  ...guardianMethodDraft,
                                  [b.id]: e.target.value,
                                })
                              }
                              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-[#151515]"
                            >
                              <option value="">Select verification method (required)...</option>
                              {GUARDIAN_VERIFICATION_METHODS.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                            <input
                              value={guardianVerificationNotesDraft[b.id] ?? ''}
                              onChange={(e) =>
                                setGuardianVerificationNotesDraft({
                                  ...guardianVerificationNotesDraft,
                                  [b.id]: e.target.value,
                                })
                              }
                              placeholder="Verification note / guardian relationship confirmed..."
                              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-[#151515]"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {b.topic_summary && (
                    <p className="rounded-lg bg-[#F2F2F2] p-3 text-xs text-[#151515]">
                      <strong>Topic Summary:</strong> {b.topic_summary}
                    </p>
                  )}

                  {!isTerminal && profileStatus === 'Approved' && (
                    <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2]/60 p-3 space-y-2 text-xs">
                      <div className="font-semibold text-[#151515]">
                        Reschedule to Published Open Slot (Africa/Accra)
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <select
                          aria-label="Select open availability slot to reschedule"
                          value={rDraft.availability_id}
                          onChange={(e) =>
                            setRescheduleDrafts({
                              ...rescheduleDrafts,
                              [b.id]: {...rDraft, availability_id: e.target.value},
                            })
                          }
                          className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515]"
                        >
                          <option value="">
                            {openSlotsForBooking.length === 0
                              ? 'No other open slots — add one under Availability'
                              : 'Choose open published slot...'}
                          </option>
                          {openSlotsForBooking.map((s) => (
                            <option key={s.id} value={String(s.id)}>
                              {s.available_date} · {s.start_time}–{s.end_time} ({s.mode})
                            </option>
                          ))}
                        </select>
                        <input
                          value={rDraft.reason}
                          onChange={(e) =>
                            setRescheduleDrafts({
                              ...rescheduleDrafts,
                              [b.id]: {...rDraft, reason: e.target.value},
                            })
                          }
                          placeholder="Reason for reschedule (optional)"
                          className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515]"
                        />
                        <button
                          type="button"
                          disabled={!rDraft.availability_id}
                          onClick={() => updateBooking(b.id, 'Rescheduled', Number(rDraft.availability_id), rDraft.reason)}
                          className="rounded-lg bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6] disabled:opacity-50 cursor-pointer"
                        >
                          Confirm Reschedule
                        </button>
                      </div>
                    </div>
                  )}

                  {b.history && b.history.length > 0 && (
                    <div className="rounded-lg border border-[#E0E0E1] bg-white p-3 text-[11px] text-[#424248] space-y-1">
                      <div className="font-semibold text-[#151515]">Appointment History</div>
                      {b.history.map((h) => (
                        <div key={h.id} className="flex flex-wrap justify-between gap-2 border-t border-[#E0E0E1]/60 pt-1">
                          <span>
                            <strong className="text-[#0B0B60]">{h.action}</strong> ({h.actor_type}):{' '}
                            {h.previous_date && h.previous_time ? `${h.previous_date} ${h.previous_time} -> ` : ''}
                            {h.new_date} {h.new_time} · {h.new_status}
                            {h.reason ? ` — ${h.reason}` : ''}
                          </span>
                          <span className="font-mono text-[#5A5A62]">{h.created_at}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-3 border-t border-[#E0E0E1] pt-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#0B0B60]">
                        Student-Facing Guidance / Appointment Response
                      </label>
                      <p className="text-[11px] text-[#5A5A62] mb-1">
                        Visible to the student or parent when checking appointment status or notifications.
                      </p>
                      <textarea
                        rows={2}
                        value={bookingResponseDraft[b.id] ?? ''}
                        onChange={(e) => setBookingResponseDraft({...bookingResponseDraft, [b.id]: e.target.value})}
                        placeholder="e.g. Call or link instructions, preparation checklist, or appointment confirmation message..."
                        className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#151515]">
                        Confidential Counsellor Private Notes (Counsellor-Only)
                      </label>
                      <textarea
                        rows={2}
                        value={bookingNotesDraft[b.id] ?? ''}
                        onChange={(e) => setBookingNotesDraft({...bookingNotesDraft, [b.id]: e.target.value})}
                        placeholder="Private case summary / session follow-up notes (never visible to students, parents, or admins)..."
                        className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>
                    <div className="rounded-lg border border-red-200 bg-red-50/40 p-3 space-y-2 text-xs">
                      <label className="flex items-center gap-2 font-semibold text-red-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={safeguardingFlagDraft[b.id] ?? false}
                          onChange={(e) =>
                            setSafeguardingFlagDraft({
                              ...safeguardingFlagDraft,
                              [b.id]: e.target.checked,
                            })
                          }
                        />
                        <span>Flag Child Safeguarding Concern (Confidential Escalation)</span>
                      </label>
                      <textarea
                        rows={2}
                        value={safeguardingNotesDraft[b.id] ?? ''}
                        onChange={(e) =>
                          setSafeguardingNotesDraft({
                            ...safeguardingNotesDraft,
                            [b.id]: e.target.value,
                          })
                        }
                        placeholder="Confidential safeguarding escalation notes (restricted strictly to assigned counsellor)..."
                        className="w-full rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-red-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateBooking(b.id)}
                        className="rounded-lg border border-[#2B40B6] bg-white px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                      >
                        Save Response &amp; Notes
                      </button>
                      {!isTerminal && (
                        <>
                          <button
                            type="button"
                            disabled={!guardianOkForMinor}
                            title={
                              guardianOkForMinor
                                ? 'Confirm appointment'
                                : 'Verify Parent/Guardian consent above before confirming a minor booking'
                            }
                            onClick={() => updateBooking(b.id, 'Confirmed')}
                            className="rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-50 cursor-pointer"
                          >
                            Confirm Session
                          </button>
                          <button
                            type="button"
                            disabled={!guardianOkForMinor}
                            title={
                              guardianOkForMinor
                                ? 'Mark session completed'
                                : 'Verify Parent/Guardian consent above before completing a minor booking'
                            }
                            onClick={() => updateBooking(b.id, 'Completed')}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            Mark Completed
                          </button>
                          <button
                            type="button"
                            onClick={() => updateBooking(b.id, 'Declined')}
                            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Decline
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'availability' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={addAvailabilitySlot} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#151515]">Add Open Appointment Slot</h2>
            <p className="text-xs text-[#5A5A62]">
              All appointment dates and times are validated in <strong>Ghana Local Time (Africa/Accra)</strong>.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#151515]">Date (Africa/Accra) *</label>
              <input
                required
                type="date"
                value={newSlot.available_date}
                onChange={(e) => setNewSlot({...newSlot, available_date: e.target.value})}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#151515]">Start Time (GMT+0) *</label>
                <input
                  required
                  type="time"
                  value={newSlot.start_time}
                  onChange={(e) => setNewSlot({...newSlot, start_time: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">End Time (GMT+0) *</label>
                <input
                  required
                  type="time"
                  value={newSlot.end_time}
                  onChange={(e) => setNewSlot({...newSlot, end_time: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#151515]">Session Mode</label>
              <select
                value={newSlot.mode}
                onChange={(e) => setNewSlot({...newSlot, mode: e.target.value as 'Telephone' | 'Online' | 'Both'})}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs"
              >
                <option value="Both">Telephone &amp; Online</option>
                <option value="Telephone">Telephone Only</option>
                <option value="Online">Online Only</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Publish Slot
            </button>
          </form>

          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#151515]">Published Availability Slots</h2>
            {slots.length === 0 ? (
              <p className="text-xs text-[#5A5A62]">No availability slots created yet.</p>
            ) : (
              <div className="divide-y divide-[#E0E0E1] text-xs">
                {slots.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="inline-flex items-center gap-2 font-mono text-[#151515]">
                      <Clock className="h-3.5 w-3.5 text-[#2B40B6]" />
                      <span>
                        {s.available_date} · {s.start_time}–{s.end_time} ({s.mode})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteSlot(s.id)}
                      className="inline-flex items-center gap-1 text-red-700 hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={saveProfile} className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#151515]">Counsellor Public Profile</h2>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B0B60]">
              <UserCheck className="h-4 w-4 text-[#2B40B6]" /> Status: {profile?.status || profileStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <div>
              <label className="block font-medium text-[#151515]">Display Name *</label>
              <input
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-[#151515]">Professional Title / Credentials</label>
              <input
                value={titleCreds}
                onChange={(e) => setTitleCreds(e.target.value)}
                placeholder="e.g. M.Ed. Guidance & Counselling, Licensed Educator"
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#151515]">Specialties (comma-separated)</label>
              <input
                value={specialtiesText}
                onChange={(e) => setSpecialtiesText(e.target.value)}
                placeholder="e.g. BECE School Selection, STEM Careers, TVET Pathways"
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#151515] mb-1">Counselling Categories</label>
              <div className="flex flex-wrap gap-2">
                {COUNSELLING_CATEGORIES.map((cat) => {
                  const active = selectedCats.includes(cat);
                  return (
                    <label key={cat} className="inline-flex items-center gap-1.5 rounded border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() =>
                          setSelectedCats(
                            active ? selectedCats.filter((c) => c !== cat) : [...selectedCats, cat]
                          )
                        }
                      />
                      <span>{cat}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#151515] mb-1">Consultation Modes</label>
              <div className="flex gap-3">
                {(['Telephone', 'Online'] as const).map((m) => (
                  <label key={m} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedModes.includes(m)}
                      onChange={() =>
                        setSelectedModes(
                          selectedModes.includes(m)
                            ? selectedModes.filter((x) => x !== m)
                            : [...selectedModes, m]
                        )
                      }
                    />
                    <span>{m}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#151515]">Professional Bio</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="rounded-lg bg-[#2B40B6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
          >
            Save Counsellor Profile
          </button>
        </form>
      )}

      {tab === 'security' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await authFetch('/api/auth/change-password', {
                  method: 'POST',
                  headers: {'Content-Type': 'application/json'},
                  body: JSON.stringify({currentPassword: curPwd, newPassword: newPwd}),
                });
                const d = await res.json();
                if (!res.ok) return flash(false, d.error || 'Could not update password.');
                flash(true, 'Password updated.');
                setCurPwd('');
                setNewPwd('');
              } catch {
                flash(false, 'Network error changing password.');
              }
            }}
            className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3"
          >
            <h2 className="font-display text-lg font-bold text-[#151515]">Change Password</h2>
            <input
              required
              type="password"
              placeholder="Current Password"
              value={curPwd}
              onChange={(e) => setCurPwd(e.target.value)}
              className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs"
            />
            <input
              required
              minLength={10}
              type="password"
              placeholder="New Password (min 10 chars)"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
            >
              Update Password
            </button>
          </form>

          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#151515]">Two-Factor Authentication (MFA)</h2>
            <p className="text-xs text-[#424248]">
              Status: <strong className="text-[#151515]">{user.mfa_enabled ? 'Enabled' : 'Not Enabled'}</strong>
            </p>
            {!user.mfa_enabled ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="Current password"
                    value={mfaSetupPwd}
                    onChange={(e) => setMfaSetupPwd(e.target.value)}
                    className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!mfaSetupPwd) return flash(false, 'Enter your current password to start MFA setup.');
                      const res = await authFetch('/api/auth/mfa/setup', {
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify({currentPassword: mfaSetupPwd}),
                      });
                      const d = await res.json();
                      if (res.ok) {
                        setMfaSetup(d);
                        setMfaSetupPwd('');
                      } else {
                        flash(false, d.error || 'Could not initialize MFA setup.');
                      }
                    }}
                    className="rounded-lg border border-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                  >
                    Generate Authenticator Secret
                  </button>
                </div>
                {mfaSetup && (
                  <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs space-y-2">
                    <div>
                      Secret: <code className="font-mono font-bold text-[#0B0B60]">{mfaSetup.secret}</code>
                    </div>
                    <div className="flex gap-2">
                      <input
                        placeholder="6-digit code"
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value)}
                        className="rounded border border-[#E0E0E1] bg-white px-2 py-1 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await authFetch('/api/auth/mfa/enable', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({code: mfaCode}),
                          });
                          const d = await res.json();
                          if (res.ok) {
                            flash(true, 'MFA enabled.');
                            setMfaSetup(null);
                            setMfaCode('');
                            onRefreshUser?.();
                          } else {
                            flash(false, d.error || 'Invalid 6-digit code.');
                          }
                        }}
                        className="rounded bg-[#2B40B6] px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                      >
                        Enable
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Current password"
                  value={mfaDisablePwd}
                  onChange={(e) => setMfaDisablePwd(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit MFA code"
                  value={mfaDisableCode}
                  onChange={(e) => setMfaDisableCode(e.target.value)}
                  className="w-32 rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!mfaDisablePwd || mfaDisableCode.trim().length < 6) {
                      return flash(false, 'Enter your current password and 6-digit MFA code to disable MFA.');
                    }
                    const res = await authFetch('/api/auth/mfa/disable', {
                      method: 'POST',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify({currentPassword: mfaDisablePwd, mfaCode: mfaDisableCode.trim()}),
                    });
                    const d = await res.json();
                    if (res.ok) {
                      flash(true, 'MFA disabled.');
                      setMfaDisablePwd('');
                      setMfaDisableCode('');
                      onRefreshUser?.();
                    } else {
                      flash(false, d.error || 'Could not disable MFA.');
                    }
                  }}
                  className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  Disable MFA
                </button>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!delPwd) {
                  return flash(false, 'Enter your current password to confirm account deletion.');
                }
                if (user.mfa_enabled && delMfaCode.trim().length < 6) {
                  return flash(false, 'Enter your 6-digit MFA code to confirm account deletion.');
                }
                if (delText.trim().toUpperCase() !== 'DELETE') {
                  return flash(false, 'Type DELETE to confirm account deletion.');
                }
                const res = await authFetch('/api/auth/account', {
                  method: 'DELETE',
                  headers: {'Content-Type': 'application/json'},
                  body: JSON.stringify({
                    currentPassword: delPwd,
                    mfaCode: user.mfa_enabled ? delMfaCode.trim() : undefined,
                  }),
                });
                const d = await res.json();
                if (res.ok) onLogout();
                else flash(false, d.error || 'Could not delete account.');
              }}
              className="border-t border-[#E0E0E1] pt-3 space-y-2"
            >
              <div className="text-xs font-semibold text-red-900">Delete My Counsellor Account</div>
              <div className="flex flex-wrap gap-2">
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  placeholder="Current password"
                  value={delPwd}
                  onChange={(e) => setDelPwd(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-xs"
                />
                {user.mfa_enabled && (
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit MFA code"
                    value={delMfaCode}
                    onChange={(e) => setDelMfaCode(e.target.value)}
                    className="w-32 rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 font-mono text-xs"
                  />
                )}
                <input
                  required
                  placeholder="Type DELETE"
                  value={delText}
                  onChange={(e) => setDelText(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
