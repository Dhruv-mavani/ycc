import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateQrDataUrl } from "@/lib/qr";
import { renderReceiptPdf } from "@/lib/receipts";
import { isKismatKeKhiladiEvent } from "@/lib/kismat-ke-khiladi";

/**
 * Rebuilds the receipt PDF for a confirmed registration from scratch (no
 * stored blob — regenerated on demand). Shared by the payment-confirmation
 * flow (email attachment), the immediate post-payment auto-download, and
 * the later re-download-by-unique-ID-or-mobile flow. Assumes unique IDs
 * have already been allocated (finalizeRegistration does this once, at
 * confirmation time).
 */
export async function buildReceiptPdf(
  registrationId: string,
  options: {
    /** Admin view: always include the payment-receipt page, even while
     * payment is still due in cash — the page still correctly labels it
     * "Registration Confirmation" / "Amount Due" rather than pretending
     * it's been paid. Only ever set this from a server-verified admin
     * session, never from a client-supplied flag. */
    forceFullReceipt?: boolean;
  } = {},
): Promise<{
  pdfBuffer: Buffer;
  registration: {
    id: string;
    captain_name: string | null;
    captain_email: string | null;
  };
  /** True when the fee is still owed in cash at the venue (pay_at_venue,
   * no online payment on record) — see the `paymentDue` field on ReceiptData. */
  paymentDue: boolean;
}> {
  const admin = createAdminClient();

  const { data: registration, error: regError } = await admin
    .from("registrations")
    .select("*")
    .eq("id", registrationId)
    .eq("status", "confirmed")
    .single();
  if (regError || !registration)
    throw regError ?? new Error("confirmed registration not found");

  const [{ data: event }, { data: college }, { data: participants }, { data: payment }] =
    await Promise.all([
      admin.from("events").select("*").eq("id", registration.event_id).single(),
      admin
        .from("colleges")
        .select("*")
        .eq("id", registration.college_id)
        .single(),
      admin
        .from("participants")
        .select("*")
        .eq("registration_id", registrationId)
        .order("is_captain", { ascending: false })
        .order("created_at"),
      admin
        .from("payments")
        .select("cashfree_payment_id, razorpay_payment_id, updated_at")
        .eq("registration_id", registrationId)
        .eq("status", "paid")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  if (!event) throw new Error("event not found");
  if (!college) throw new Error("college not found");

  const missingUniqueId = (participants ?? []).filter((p) => !p.unique_id);
  if (missingUniqueId.length > 0) {
    // Shouldn't happen for a confirmed registration (unique IDs are
    // allocated at confirmation time), but surfacing a clear cause here
    // beats generateQrDataUrl throwing an opaque "Invalid data" a few
    // lines down for a null unique_id.
    throw new Error(
      `Registration ${registrationId} is confirmed but ${missingUniqueId.length} participant(s) are missing a unique_id — check-in ID allocation may have failed`,
    );
  }

  const participantsWithQr = await Promise.all(
    (participants ?? []).map(async (p) => ({
      name: p.name,
      uniqueId: p.unique_id!,
      qrDataUrl: await generateQrDataUrl(p.unique_id!),
    })),
  );

  // No online (Razorpay) payment on record for a fee-owing registration
  // means it's a pay_at_venue entry — cash is still due at the venue. This
  // is derived from actual data (not the event's pay_at_venue flag) so the
  // receipt always reflects reality even if that flag changes later.
  const paymentDue = !payment && event.fee_paise > 0;

  const pdfBuffer = await renderReceiptPdf({
    registrationId: registration.id,
    eventName: event.name,
    // Kaun Banega Lakhpati keeps its own Yuva Lakhpati-themed ID card even
    // though its registration became team-based (event.type "cricket") —
    // the quiz card is tied to this event's branding, not to the
    // registration-type plumbing it originally rode in on.
    eventType: event.slug === "kaun-banega-lakhpati" ? "quiz" : event.type,
    collegeName: college.name,
    collegeCity: registration.city ?? college.city,
    teamName: registration.team_name,
    type: registration.type,
    basePaise: event.fee_paise,
    paidAt: payment?.updated_at ?? new Date().toISOString(),
    // razorpay_payment_id for every new transaction; cashfree_payment_id
    // only ever populated for registrations paid before the Razorpay
    // switch — both land in the same "Transaction ID" field on the receipt.
    transactionId: payment?.razorpay_payment_id ?? payment?.cashfree_payment_id ?? null,
    captainName: registration.captain_name,
    participants: participantsWithQr,
    includeCongratsLetter:
      (registration.type === "team" && !event.requires_referral) ||
      // One-person Kismat Ke Khiladi entries get the same invitation pass
      // teams always did (the quiz's individuals don't).
      (registration.type === "individual" && isKismatKeKhiladiEvent(event.slug)),
    paymentDue,
    // Only hidden while payment is still due — once a staff member marks
    // the cash payment paid (adding a `payments` row), paymentDue flips to
    // false and this same PDF (from the same "Download receipt" flow)
    // starts including the payment-receipt page automatically. Admins
    // always get the full PDF (forceFullReceipt) regardless of payment
    // status, across every registration type — team squads and
    // Partner/Co-Partner registrations alike.
    hideReceiptPage: !options.forceFullReceipt && event.hide_receipt_page && paymentDue,
    gstExempt: event.gst_exempt,
    // Kismat Ke Khiladi is a games event with no physical entry check — no
    // point printing an ID card nobody's asked to show. Box Cricket keeps
    // its ID cards (mandatory at the venue). See hideIdCards on ReceiptData
    // and hasIdCards on InvitationLetterData for what this actually swaps.
    hideIdCards: isKismatKeKhiladiEvent(event.slug),
  });

  return { pdfBuffer, registration, paymentDue };
}
