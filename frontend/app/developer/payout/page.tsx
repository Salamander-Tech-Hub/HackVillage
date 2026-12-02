import Link from "next/link";
import { PayoutAccountPanel } from "@/components/developer/PayoutAccountPanel";
import { requirePageRole } from "@/lib/access";

export const metadata = { title: "Payout account" };

export default async function DeveloperPayoutPage() {
  await requirePageRole("DEVELOPER");

  return (
    <main className="org-shell" style={{ display: "block", padding: "2rem" }}>
      <p className="brand-sm">Developer</p>
      <h1 className="dashboard-title">Payout account</h1>
      <p className="lede">Save the M-Pesa or bank account that receives a prize, then choose it for a winning team.</p>
      <PayoutAccountPanel />
      <p style={{ marginTop: "1.5rem" }}>
        <Link className="btn" href="/attendee">
          Back to workspace
        </Link>
      </p>
    </main>
  );
}
