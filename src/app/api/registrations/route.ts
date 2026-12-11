import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationRequestSchema } from "@/lib/validations/registration";
import { applyGst } from "@/lib/gst";
import { createTeamRegistration } from "@/lib/create-team-registration";
import { createSelfIndividualRegistration } from "@/lib/create-self-individual-registration";
import { confirmPayAtVenueRegistration } from "@/lib/confirm-pay-at-venue-registration";
import { isRazorpayEnabled } from "@/lib/app-settings";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = registrationRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid registration data", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const admin = createAdminClient();

  if (input.type === "team") {
    const result = await createTeamRegistration(admin, {
      eventId: input.eventId,
      collegeId: input.collegeId,
      city: input.city,
      teamName: input.teamName,
      captainEmail: input.captainEmail,
      players: input.players,
      referredByCollegeCampusPartnerId: input.referredByCollegeCampusPartnerId,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      registrationId: result.registrationId,
      amountPaise: result.amountPaise,
      basePaise: result.basePaise,
      cgstPaise: result.cgstPaise,
      sgstPaise: result.sgstPaise,
      igstPaise: result.igstPaise,
      confirmed: result.confirmed,
    });
  }

  if (input.type === "self_individual") {
    const result = await createSelfIndividualRegistration(admin, {
      eventId: input.eventId,
      collegeId: input.collegeId,
      city: input.city,
      name: input.name,
      phone: input.phone,
      email: input.email,
      referredByCollegeCampusPartnerId: input.referredByCollegeCampusPartnerId,
      referredByPromotionalPartnerId: input.referredByPromotionalPartnerId,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      registrationId: result.registrationId,
      amountPaise: result.amountPaise,
      basePaise: result.basePaise,
      cgstPaise: result.cgstPaise,
      sgstPaise: result.sgstPaise,
      igstPaise: result.igstPaise,
      confirmed: result.confirmed,
    });
  }

  const { data: event, error: eventError } = await admin
    .from("events")
    .select("*")
    .eq("id", input.eventId)
    .eq("is_active", true)
    .maybeSingle();

  if (eventError || !event) {
    return NextResponse.json(
      { error: "Event not found or no longer accepting registrations" },
      { status: 404 },
    );
  }

  if (event.type !== "quiz") {
    return NextResponse.json(
      { error: "This event does not accept individual registrations" },
      { status: 400 },
    );
  }

  const { data: college } = await admin
    .from("colleges")
    .select("id")
    .eq("id", input.collegeId)
    .maybeSingle();

  if (!college) {
    return NextResponse.json({ error: "Select a valid college" }, { status: 400 });
  }

  // Only checked against confirmed (paid) entries — a failed or abandoned
  // pending_payment attempt must still be retryable with the same number.
  const { data: existingIndividual } = await admin
    .from("registrations")
    .select("id")
    .eq("event_id", event.id)
    .eq("type", "individual")
    .eq("captain_phone", input.phone)
    .eq("status", "confirmed")
    .maybeSingle();

  if (existingIndividual) {
    return NextResponse.json(
      { error: "This phone number is already registered for this event" },
      { status: 409 },
    );
  }

  const gst = applyGst(event.fee_paise, event.gst_exempt);

  const { data: registration, error: regError } = await admin
    .from("registrations")
    .insert({
      event_id: event.id,
      college_id: college.id,
      city: input.city,
      type: "individual",
      team_name: null,
      captain_name: input.name,
      captain_phone: input.phone,
      captain_email: null,
      amount_paise: gst.totalPaise,
      status: "pending_payment",
      referred_by_partner_id: input.referredByPartnerId ?? null,
    })
    .select("*")
    .single();

  if (regError || !registration) {
    return NextResponse.json(
      { error: "Could not create registration" },
      { status: 500 },
    );
  }

  const { error: participantsError } = await admin.from("participants").insert([
    {
      registration_id: registration.id,
      name: input.name,
      phone: input.phone as string | null,
      email: null as string | null,
      is_captain: false,
      age: input.age,
      gender: input.gender,
    },
  ]);

  if (participantsError) {
    return NextResponse.json(
      { error: "Could not save participants" },
      { status: 500 },
    );
  }

  // Same kill-switch fallback as create-team-registration.ts — see
  // app-settings.ts for why a settings-read failure falls to cash (OFF),
  // not to live payments.
  const fallsBackToCash = event.pay_at_venue || !(await isRazorpayEnabled());
  if (fallsBackToCash) {
    await confirmPayAtVenueRegistration(admin, registration.id);
  }

  return NextResponse.json({
    registrationId: registration.id,
    amountPaise: registration.amount_paise,
    basePaise: gst.basePaise,
    cgstPaise: gst.cgstPaise,
    sgstPaise: gst.sgstPaise,
    igstPaise: gst.igstPaise,
    confirmed: fallsBackToCash,
  });
}
