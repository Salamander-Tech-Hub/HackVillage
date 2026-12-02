"use client";

import { useEffect, useState, type FormEvent } from "react";
import { assignJudge, listEventJudges, removeJudge } from "@/lib/judgeApi";

export function AssignJudgeForm({ eventId, status }: { eventId: string; status: string }) {
  const [email, setEmail] = useState("");
  const [judges, setJudges] = useState<
    { id: string; judgeId: string; judgeEmail: string; judgeName: string | null }[]
  >([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canRemove = status !== "JUDGING" && status !== "CLOSED" && status !== "ARCHIVED";

  useEffect(() => {
    listEventJudges(eventId)
      .then((payload) => setJudges(payload.judges))
      .catch(() => setJudges([]));
  }, [eventId]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setBusy(true);
      setMessage(null);
      await assignJudge(eventId, email);
      const payload = await listEventJudges(eventId);
      setJudges(payload.judges);
      setEmail("");
      setMessage("Judge assigned.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to assign judge.");
    } finally {
      setBusy(false);
    }
  }

  async function onRemove(judgeId: string) {
    try {
      setBusy(true);
      setMessage(null);
      await removeJudge(eventId, judgeId);
      const payload = await listEventJudges(eventId);
      setJudges(payload.judges);
      setMessage("Judge removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to remove judge.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="org-form" onSubmit={(event) => void onSubmit(event)}>
      <h2 className="dashboard-title" style={{ fontSize: "1.4rem" }}>
        Judges
      </h2>
      {judges.length === 0 ? (
        <p className="muted">No judges assigned yet.</p>
      ) : (
        <ul>
          {judges.map((judge) => (
            <li key={judge.judgeId || judge.judgeEmail}>
              {judge.judgeName ?? judge.judgeEmail} · {judge.judgeEmail}
              {canRemove ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => void onRemove(judge.judgeId)}
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <input
        className="org-input"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="name@example.com"
        disabled={busy}
        required
      />
      <button type="submit" className="btn" disabled={busy}>
        {busy ? "Assigning..." : "Assign judge"}
      </button>
      {message ? <p className="muted">{message}</p> : null}
    </form>
  );
}
