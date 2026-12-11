import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { TeamRegistrationForm } from "@/components/registration/team-registration-form";
import { SelfTeamRegistrationForm } from "@/components/registration/self-team-registration-form";
import { GoGoaGoneIndividualForm } from "@/components/registration/go-goa-gone-individual-form";
import { isKismatKeKhiladiEvent } from "@/lib/kismat-ke-khiladi";
import { IndividualRegistrationForm } from "@/components/registration/individual-registration-form";
import { SchoolRegistrationForm } from "@/components/registration/school-registration-form";
import { IndividualFreeRegistrationForm } from "@/components/registration/individual-free-registration-form";
import { RegistrationSteps } from "@/components/registration/registration-steps";
import { BackButton } from "@/components/site/back-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserPlus, Download, Clock } from "lucide-react";

export default async function RegisterPage({
  params,
}: {
  params: Promise<{ eventSlug: string }>;
}) {
  const [{ eventSlug }, supabase] = await Promise.all([params, createClient()]);
  const [
    { data: event },
    { data: colleges },
    { data: campusPartners },
    { data: classPartners },
    { data: schools },
    { data: promotionalPartners },
  ] = await Promise.all([
      supabase
        .from("events")
        .select("*")
        .eq("slug", eventSlug)
        .eq("is_active", true)
        .maybeSingle(),
      supabase
        .from("colleges")
        .select("id, name, initials, city")
        .eq("is_public", true)
        .order("name"),
      supabase
        .from("partner_program_applications")
        .select("id, name, team_code")
        .eq("partner_type", "campus")
        .eq("status", "approved")
        .order("name"),
      supabase
        .from("partner_program_applications")
        .select("id, name, team_code")
        .eq("partner_type", "class")
        .eq("status", "approved")
        .order("name"),
      supabase
        .from("schools")
        .select("id, name")
        .eq("is_public", true)
        .order("name"),
      // Only actually used on the Go Goa Gone form's optional "referred by"
      // field (see GoGoaGoneIndividualForm) — fetched unconditionally here
      // like colleges/schools above, rather than branching on eventSlug.
      // No `name` here deliberately — this list is visible to every
      // registrant, not just the partner themselves, so the dropdown shows
      // only the code, never who it belongs to.
      supabase
        .from("promotional_partner_applications")
        .select("id, code")
        .order("code"),
    ]);

  if (!event) notFound();

  // The API route (createTeamRegistration) enforces this same check
  // server-side too — this is just the UI half, so a closed event's
  // register page never even shows the form to begin with, matching the
  // "Coming Soon" state on the homepage and the event's own marketing page.
  if (!event.registration_open) {
    return (
      <div className="min-h-screen bg-background relative overflow-hidden pb-24">
        <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(0,0,0,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,0,0,0.02)_1px,transparent_1px)] bg-[size:40px_40px] [mask-image:radial-gradient(ellipse_80%_50%_at_50%_50%,#000_70%,transparent_100%)]"></div>
        <div className="mx-auto max-w-lg px-4 pt-32 relative z-10">
          <BackButton className="mb-8 text-slate-500 hover:text-slate-900 transition-colors" />
          <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-2xl shadow-slate-200/50">
            <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200">
              <Clock className="size-7 text-amber-600" />
            </div>
            <Badge
              variant="secondary"
              className="mb-4 bg-amber-100 text-amber-700 border border-amber-200 px-2.5 py-1 text-xs"
            >
              Coming Soon
            </Badge>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2">
              {event.name}
            </h1>
            <p className="text-slate-500 text-sm sm:text-base">
              Registration isn&apos;t open yet — check back soon!
            </p>
          </div>
        </div>
      </div>
    );
  }

  // These are the only registrations that require joining WhatsApp +
  // Instagram first (see RegistrationSteps) — every other event's form
  // renders straight away, same as before.
  const requiresCommunityGate =
    event.type === "individual_free" ||
    isKismatKeKhiladiEvent(event.slug) ||
    event.slug === "cricket-championship-2026" ||
    event.slug === "kaun-banega-lakhpati";

  const partnerOptions = [
    ...(campusPartners ?? []).map((p) => ({ ...p, type: "campus" as const })),
    ...(classPartners ?? []).map((p) => ({ ...p, type: "class" as const })),
  ];

  return (
    <div className="min-h-screen bg-background relative overflow-hidden pb-24">
      {/* Background grid */}
      <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(0,0,0,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,0,0,0.02)_1px,transparent_1px)] bg-[size:40px_40px] [mask-image:radial-gradient(ellipse_80%_50%_at_50%_50%,#000_70%,transparent_100%)]"></div>

      <div className="mx-auto max-w-3xl px-4 pt-32 relative z-10">
        <BackButton className="mb-8 text-slate-500 hover:text-slate-900 transition-colors" />
        
        <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-2xl shadow-slate-200/50">
          <div className="p-8 sm:p-12 border-b border-slate-100 relative bg-slate-50/50">
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <UserPlus className="w-32 h-32 sm:w-48 sm:h-48 text-slate-900" />
            </div>
            
            {event.type === "school" ? (
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight relative z-10 break-words">
                YCC Super Champs Program
              </h1>
            ) : event.type === "individual_free" ? (
              <>
                <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mb-3 tracking-tight relative z-10 break-words">
                  Register — {event.name}
                </h1>
                <p className="text-slate-500 text-base sm:text-lg max-w-xl relative z-10">
                  Fill in your details to register — free entry, no payment required.
                </p>
              </>
            ) : (
              <>
                <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mb-3 tracking-tight relative z-10 break-words">
                  Register — {event.name}
                </h1>
                <p className="text-slate-500 text-base sm:text-lg max-w-xl relative z-10">
                  {event.fee_paise === 0
                    ? "Fill in your details to register — free entry, no payment required."
                    : event.pay_at_venue
                      ? "Fill in your details to register — entry fee is payable in cash at the venue."
                      : "Fill in your details, then complete payment to confirm your spot."}
                </p>
              </>
            )}

            {event.type === "school" ? (
              <Button
                variant="outline"
                size="sm"
                className="mt-4 gap-2 rounded-full border-slate-200 shadow-sm bg-white hover:bg-slate-50 text-slate-700 font-semibold relative z-10"
                nativeButton={false}
                render={
                  <Link href="/super-champs/certificate">
                    <Download className="size-4 text-blue-600" />
                    Download your certificate
                  </Link>
                }
              />
            ) : event.type === "individual_free" ? (
              <Button
                variant="outline"
                size="sm"
                className="mt-4 gap-2 rounded-full border-slate-200 shadow-sm bg-white hover:bg-slate-50 text-slate-700 font-semibold relative z-10"
                nativeButton={false}
                render={
                  <Link href="/jackpot-heist/certificate">
                    <Download className="size-4 text-blue-600" />
                    Download your certificate
                  </Link>
                }
              />
            ) : null}
          </div>

          <div className="p-6 sm:p-12">
            {(() => {
              const form =
                event.type === "school" ? (
                  <SchoolRegistrationForm
                    eventId={event.id}
                    eventName={event.name}
                    schools={schools ?? []}
                  />
                ) : event.type === "individual_free" ? (
                  <IndividualFreeRegistrationForm
                    eventId={event.id}
                    eventName={event.name}
                    colleges={colleges ?? []}
                  />
                ) : event.type === "cricket" ? (
                  event.requires_referral ? (
                    <TeamRegistrationForm
                      eventId={event.id}
                      eventName={event.name}
                      maxTeamSize={event.max_team_size ?? 6}
                      feePaise={event.fee_paise}
                      campusPartners={campusPartners ?? []}
                      classPartners={classPartners ?? []}
                    />
                  ) : isKismatKeKhiladiEvent(event.slug) ? (
                    <GoGoaGoneIndividualForm
                      eventId={event.id}
                      eventName={event.name}
                      feePaise={event.fee_paise}
                      payAtVenue={event.pay_at_venue}
                      gstExempt={event.gst_exempt}
                      colleges={colleges ?? []}
                      promotionalPartners={promotionalPartners ?? []}
                    />
                  ) : (
                    <SelfTeamRegistrationForm
                      eventId={event.id}
                      eventName={event.name}
                      maxTeamSize={event.max_team_size ?? 6}
                      feePaise={event.fee_paise}
                      payAtVenue={event.pay_at_venue}
                      gstExempt={event.gst_exempt}
                      requireTerms={event.slug === "cricket-championship-2026"}
                      hideEmailField={event.slug === "cricket-championship-2026"}
                      colleges={colleges ?? []}
                    />
                  )
                ) : (
                  <IndividualRegistrationForm
                    eventId={event.id}
                    eventName={event.name}
                    feePaise={event.fee_paise}
                    colleges={colleges ?? []}
                    partnerOptions={partnerOptions}
                  />
                );

              return requiresCommunityGate ? (
                <RegistrationSteps>{form}</RegistrationSteps>
              ) : (
                form
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
