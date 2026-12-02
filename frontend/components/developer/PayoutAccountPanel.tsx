"use client";

import { useEffect, useState, type FormEvent } from "react";

type Recipient = {
  id: string;
  type: "MPESA" | "BANK";
  displayName: string;
  maskedAccount: string;
  verified: boolean;
};

type PrizeDuty = {
  submissionId: string;
  title: string;
  eventTitle: string;
  payoutRecipientId: string | null;
  payee: Recipient | null;
  milestone: { reportUrl: string | null; approvedAt: string | null } | null;
  recipients: (Recipient & { ownerName: string })[];
};

export function PayoutAccountPanel() {
  const [type, setType] = useState<"MPESA" | "BANK">("MPESA");
  const [account, setAccount] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [saved, setSaved] = useState<Recipient | null>(null);
  const [prizes, setPrizes] = useState<PrizeDuty[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([loadRecipient(), loadPrizes()]).then(([recipient, duties]) => {
      setSaved(recipient);
      setPrizes(duties);
    });
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setBusy(true);
      setMessage(null);
      const response = await fetch("/api/me/payout-recipient", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          account,
          displayName,
          bankCode: type === "BANK" ? bankCode : undefined,
        }),
      });
      const payload = (await response.json()) as {
        recipient?: Recipient;
        error?: { message?: string };
      };
      if (!response.ok || !payload.recipient) {
        throw new Error(payload.error?.message ?? "Unable to save the payout account.");
      }
      setSaved(payload.recipient);
      setAccount("");
      setPrizes(await loadPrizes());
      setMessage("Payout account saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save the payout account.");
    } finally {
      setBusy(false);
    }
  }

  async function choosePayee(submissionId: string, recipientId: string) {
    setMessage(null);
    const response = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/payee`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipientId }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as { error?: { message?: string } };
      setMessage(payload.error?.message ?? "Unable to choose that account.");
      return;
    }
    setPrizes(await loadPrizes());
    setMessage("This account will receive the prize.");
  }

  async function submitHandover(submissionId: string, reportUrl: string) {
    setMessage(null);
    const response = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/milestone`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportUrl }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as { error?: { message?: string } };
      setMessage(payload.error?.message ?? "Unable to submit the handover.");
      return;
    }
    setPrizes(await loadPrizes());
    setMessage("Handover submitted. The organizer can approve it.");
  }

  return (
    <section className="org-form">
      {saved ? (
        <p role="status">
          Saved account: <strong>{saved.displayName}</strong> · {saved.type} · {saved.maskedAccount}
        </p>
      ) : (
        <p className="muted">No payout account saved yet.</p>
      )}
      <form onSubmit={(event) => void onSubmit(event)}>
        <label className="org-field">
          Method
          <select
            className="org-input"
            value={type}
            onChange={(event) => setType(event.target.value as "MPESA" | "BANK")}
          >
            <option value="MPESA">M-Pesa</option>
            <option value="BANK">Bank</option>
          </select>
        </label>
        <label className="org-field">
          Account name
          <input
            className="org-input"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
          />
        </label>
        <label className="org-field">
          Account number
          <input
            className="org-input"
            value={account}
            onChange={(event) => setAccount(event.target.value)}
            autoComplete="off"
            minLength={6}
            required
          />
        </label>
        {type === "BANK" ? (
          <label className="org-field">
            Bank code
            <input
              className="org-input"
              value={bankCode}
              onChange={(event) => setBankCode(event.target.value)}
              minLength={1}
              maxLength={20}
              required
            />
          </label>
        ) : null}
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "Saving..." : "Save payout account"}
        </button>
      </form>

      {prizes.length > 0 ? (
        <div>
          <h2 className="dashboard-title" style={{ fontSize: "1.3rem" }}>
            Winning prizes
          </h2>
          <ul className="org-record-list">
            {prizes.map((prize) => (
              <PrizeRow
                key={prize.submissionId}
                prize={prize}
                onChoose={(recipientId) => void choosePayee(prize.submissionId, recipientId)}
                onHandover={(reportUrl) => void submitHandover(prize.submissionId, reportUrl)}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {message ? <p className="muted">{message}</p> : null}
    </section>
  );
}

function PrizeRow({
  prize,
  onChoose,
  onHandover,
}: {
  prize: PrizeDuty;
  onChoose: (recipientId: string) => void;
  onHandover: (reportUrl: string) => void;
}) {
  const [reportUrl, setReportUrl] = useState(prize.milestone?.reportUrl ?? "");
  return (
    <li>
      <strong>
        {prize.eventTitle} · {prize.title}
      </strong>
      <p className="muted small">
        {prize.payee
          ? `Paying ${prize.payee.displayName} · ${prize.payee.maskedAccount}`
          : "Choose which verified account receives this prize."}
      </p>
      {prize.recipients.length > 0 ? (
        <label className="org-field">
          Payee
          <select
            className="org-input"
            aria-label={`Payee for ${prize.title}`}
            value={prize.payoutRecipientId ?? ""}
            onChange={(event) => {
              if (event.target.value) onChoose(event.target.value);
            }}
          >
            <option value="">Select an account</option>
            {prize.recipients.map((recipient) => (
              <option key={recipient.id} value={recipient.id}>
                {recipient.ownerName} · {recipient.maskedAccount}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted small">Save a payout account before choosing a payee.</p>
      )}
      {prize.milestone?.approvedAt ? (
        <p className="muted small">Handover approved.</p>
      ) : (
        <form
          className="org-form-actions"
          onSubmit={(event) => {
            event.preventDefault();
            onHandover(reportUrl);
          }}
        >
          <input
            className="org-input"
            type="url"
            aria-label={`Handover link for ${prize.title}`}
            placeholder="https://..."
            value={reportUrl}
            onChange={(event) => setReportUrl(event.target.value)}
            required
          />
          <button type="submit" className="btn">
            Submit handover
          </button>
        </form>
      )}
    </li>
  );
}

async function loadRecipient(): Promise<Recipient | null> {
  const response = await fetch("/api/me/payout-recipient", { credentials: "same-origin" });
  if (!response.ok) return null;
  const payload = (await response.json()) as { recipient: Recipient | null };
  return payload.recipient;
}

async function loadPrizes(): Promise<PrizeDuty[]> {
  const response = await fetch("/api/me/prizes", { credentials: "same-origin" });
  if (!response.ok) return [];
  const payload = (await response.json()) as { prizes: PrizeDuty[] };
  return payload.prizes;
}
