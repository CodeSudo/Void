import { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import type { Track } from '../domain/music';
import { songRef } from '../domain/invites';

const reasons = ['Playback problem', 'Wrong song', 'Incorrect details', 'Lyrics issue', 'Other'];
export function ReportSong({ song, uid, close }: { song: Track; uid: string; close(): void }) {
  const [reason, setReason] = useState(reasons[0]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  return (
    <form
      className="song-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        try {
          await addDoc(collection(db, 'songReports'), {
            uid,
            ...songRef(song),
            reason,
            note: note.trim(),
            createdAt: serverTimestamp(),
          });
          toast.success('Report submitted');
          close();
        } catch {
          toast.error('Couldn’t submit this report. Please try again.');
          setBusy(false);
        }
      }}
    >
      <label>
        Issue
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {reasons.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <label>
        Details (optional)
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </label>
      <p className="hint">
        Your report includes the recording details and your account ID. Only Void’s team can read it.
      </p>
      <button className="btn pri" disabled={busy}>
        {busy ? 'Submitting…' : 'Submit report'}
      </button>
    </form>
  );
}
