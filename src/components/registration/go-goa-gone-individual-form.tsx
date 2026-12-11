"use client";

import { CitySelect, CollegePlaceholder } from "@/components/registration/city-field";
import { collegesInCity, individualCollegeId, type CityCollege } from "@/lib/cities";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  selfIndividualRegistrationSchema,
  type SelfIndividualRegistrationInput,
} from "@/lib/validations/registration";
import { RazorpayCheckoutButton } from "@/components/registration/razorpay-checkout-button";
import { GoGoaGoneTermsContent } from "@/components/registration/go-goa-gone-terms-content";

interface PromotionalPartnerOption {
  id: string;
  code: string | null;
}

/**
 * One-person entry for Kismat Ke Khiladi. Replaces the team
 * form for this event: everyone registers (and plays the games) on their
 * own code instead of a captain registering a squad.
 */
export function GoGoaGoneIndividualForm({
  eventId,
  eventName,
  feePaise,
  payAtVenue = false,
  gstExempt = false,
  colleges,
  promotionalPartners,
}: {
  eventId: string;
  eventName: string;
  feePaise: number;
  /** Skips online payment — the registration confirms immediately. */
  payAtVenue?: boolean;
  gstExempt?: boolean;
  colleges: CityCollege[];
  promotionalPartners: PromotionalPartnerOption[];
}) {
  const router = useRouter();
  const [redirecting, setRedirecting] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [submitted, setSubmitted] = useState<{
    registrationId: string;
    name: string;
    phone: string;
  } | null>(null);
  // Raw text the visitor types for the promotional code — separate from
  // the form's own referredByPromotionalPartnerId field (which holds the
  // matched partner's id, not the typed text) since there's no longer a
  // dropdown to pick a real option from. Matched/invalid state is derived
  // from this on every render rather than stored separately, so it can
  // never drift out of sync with what's actually typed.
  const [promoCodeText, setPromoCodeText] = useState("");
  const trimmedPromoCode = promoCodeText.trim();
  const promoCodeMatch = trimmedPromoCode
    ? promotionalPartners.find(
        (p) => (p.code ?? "").toLowerCase() === trimmedPromoCode.toLowerCase(),
      )
    : undefined;
  const promoCodeInvalid = trimmedPromoCode.length > 0 && !promoCodeMatch;

  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<SelfIndividualRegistrationInput>({
    resolver: zodResolver(selfIndividualRegistrationSchema),
    defaultValues: {
      type: "self_individual",
      eventId,
      collegeId: "",
      name: "",
      phone: "",
      email: "",
      referredByPromotionalPartnerId: "",
    },
  });

  const city = useWatch({ control, name: "city" });
  const cityColleges = collegesInCity(colleges, city);
  const individualId = individualCollegeId(colleges);

  function selectCity(next: string) {
    setValue("collegeId", collegesInCity(colleges, next).length === 0 ? individualCollegeId(colleges) : "");
  }

  async function onSubmit(values: SelfIndividualRegistrationInput) {
    try {
      const res = await fetch("/api/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        toast.error(errorData.error ?? "Could not submit registration");
        return;
      }

      const data = await res.json();

      // pay_at_venue / free events are already confirmed server-side — go
      // straight to the success page, which downloads the receipt.
      if (data.confirmed) {
        setRedirecting(true);
        router.push(`/payment/success?registration=${data.registrationId}`);
        return;
      }

      setSubmitted({
        registrationId: data.registrationId,
        name: values.name,
        phone: values.phone,
      });
    } catch {
      toast.error("Network error — please check your connection and try again");
    }
  }

  function onInvalid() {
    toast.error("Please fix the highlighted fields before submitting");
  }

  if (submitted) {
    // No "Review & pay" step — registering goes straight into Razorpay's
    // own payment widget (autoOpen below), which already shows the real
    // amount itself. The button still renders underneath as a manual
    // fallback if the auto-open fails or gets dismissed.
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <p className="text-sm text-muted-foreground">
          Opening payment for your ₹
          {(feePaise / 100).toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}{" "}
          registration...
        </p>
        <div className="w-full max-w-xs">
          <RazorpayCheckoutButton
            registrationId={submitted.registrationId}
            eventName={eventName}
            prefillName={submitted.name}
            prefillEmail={null}
            prefillPhone={submitted.phone}
            autoOpen
          />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Your details</CardTitle>
          <CardDescription>
            {feePaise === 0 ? (
              "Free entry — no payment required"
            ) : (
              <>
                Entry fee: ₹{(feePaise / 100).toLocaleString("en-IN")} per person
                {gstExempt ? "" : " + 18% GST"}
                {payAtVenue ? " — payable in cash at the venue" : ""}
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="City" error={errors.city?.message}>
            <Controller
              control={control}
              name="city"
              render={({ field }) => (
                <CitySelect
                  value={field.value}
                  onChange={(c) => {
                    field.onChange(c);
                    selectCity(c);
                  }}
                />
              )}
            />
          </Field>
          <Field label="College" error={errors.collegeId?.message}>
            {cityColleges.length === 0 ? (
              <CollegePlaceholder city={city} />
            ) : (
            <Controller
              control={control}
              name="collegeId"
              render={({ field }) => (
                <SearchableSelect
                  value={field.value}
                  onChange={(v) => field.onChange(v ?? "")}
                  placeholder="Search for your college..."
                  emptyText="No college matches — try a different search."
                  options={[...cityColleges, ...colleges.filter((c) => c.id === individualId)].map((c) => ({
                    value: c.id,
                    label: `${c.initials}  •  ${c.name}`,
                  }))}
                />
              )}
            />
            )}
          </Field>

          <Field label="Full name" error={errors.name?.message}>
            <Input {...register("name")} placeholder="Your full name" autoComplete="name" />
          </Field>

          <Field label="WhatsApp number" error={errors.phone?.message}>
            <Input
              {...register("phone")}
              inputMode="numeric"
              placeholder="10-digit mobile"
              autoComplete="tel-national"
            />
          </Field>

          <Field label="Email ID (optional)" error={errors.email?.message}>
            <Input
              {...register("email")}
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
            />
          </Field>

          <Field
            label="Enter YCC Promotional Code"
            error={
              promoCodeInvalid
                ? "Invalid code — please check and try again."
                : errors.referredByPromotionalPartnerId?.message
            }
          >
            <Controller
              control={control}
              name="referredByPromotionalPartnerId"
              render={({ field }) => (
                <Input
                  value={promoCodeText}
                  onChange={(e) => {
                    const text = e.target.value;
                    setPromoCodeText(text);
                    const trimmed = text.trim();
                    // Plain text, no dropdown — this field is visible to
                    // every registrant, not just the partner themselves,
                    // so listing every code (even without a name attached)
                    // would let anyone browse/harvest the full list.
                    const match = trimmed
                      ? promotionalPartners.find(
                          (p) => (p.code ?? "").toLowerCase() === trimmed.toLowerCase(),
                        )
                      : undefined;
                    field.onChange(match ? match.id : "");
                  }}
                  placeholder="Enter your code — leave blank if none"
                  aria-invalid={promoCodeInvalid}
                  className={
                    promoCodeMatch
                      ? "border-emerald-500 focus-visible:border-emerald-500 focus-visible:ring-emerald-500/20 dark:border-emerald-500"
                      : undefined
                  }
                />
              )}
            />
          </Field>
        </CardContent>
      </Card>

      <div className="flex items-start gap-2.5">
        <Checkbox
          id="agreedToTerms"
          checked={agreedToTerms}
          onCheckedChange={(checked) => setAgreedToTerms(checked === true)}
          className="mt-0.5"
        />
        <Label htmlFor="agreedToTerms" className="font-normal">
          I agree to the{" "}
          <button
            type="button"
            onClick={() => setTermsOpen(true)}
            className="font-medium text-primary underline underline-offset-2"
          >
            T&amp;C
          </button>
          <span className="text-destructive"> *</span>
        </Label>
      </div>

      <Button
        type="submit"
        className="w-full h-12 text-base font-semibold"
        disabled={isSubmitting || redirecting || !agreedToTerms}
      >
        {isSubmitting || redirecting ? (
          <>
            <Loader2 className="size-4 shrink-0 animate-spin" /> Submitting...
          </>
        ) : payAtVenue ? (
          "Register"
        ) : (
          "Continue to payment"
        )}
      </Button>

      <Dialog open={termsOpen} onOpenChange={setTermsOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Kismat Ke Khiladi — Terms &amp; Conditions</DialogTitle>
          </DialogHeader>
          <GoGoaGoneTermsContent />
        </DialogContent>
      </Dialog>
    </form>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {error ? <p className="text-destructive text-xs">{error}</p> : null}
    </div>
  );
}
