"use client";

import { CitySelect, CollegePlaceholder } from "@/components/registration/city-field";
import { collegesInCity, individualCollegeId, type CityCollege } from "@/lib/cities";
import { useState } from "react";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  individualRegistrationSchema,
  type IndividualRegistrationInput,
} from "@/lib/validations/registration";
import { RazorpayCheckoutButton } from "@/components/registration/razorpay-checkout-button";

interface PartnerOption {
  id: string;
  name: string;
  team_code: string | null;
  type: "campus" | "class";
}

export function IndividualRegistrationForm({
  eventId,
  eventName,
  feePaise,
  colleges,
  partnerOptions,
}: {
  eventId: string;
  eventName: string;
  feePaise: number;
  colleges: CityCollege[];
  partnerOptions: PartnerOption[];
}) {
  const [submitted, setSubmitted] = useState<{
    registrationId: string;
    amountPaise: number;
    name: string;
    phone: string;
  } | null>(null);

  const individualId = individualCollegeId(colleges);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<IndividualRegistrationInput>({
    resolver: zodResolver(individualRegistrationSchema),
    defaultValues: {
      type: "individual",
      eventId,
      collegeId: "",
      name: "",
      phone: "",
      referredByPartnerId: "",
    },
  });

  const city = useWatch({ control, name: "city" });
  const cityColleges = collegesInCity(colleges, city);

  function selectCity(next: string) {
    setValue("collegeId", collegesInCity(colleges, next).length === 0 ? individualId : "");
  }

  async function onSubmit(values: IndividualRegistrationInput) {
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
      setSubmitted({
        registrationId: data.registrationId,
        amountPaise: data.amountPaise,
        name: values.name,
        phone: values.phone,
      });
    } catch {
      toast.error("Network error — please check your connection and try again");
    }
  }

  // Fires when zod blocks the submit — the inline red text under a field
  // explains which one, but it can easily be scrolled out of view, so this
  // toast is the always-visible signal that something needs fixing.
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
          {(submitted.amountPaise / 100).toLocaleString("en-IN", {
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
            Entry fee: ₹{(feePaise / 100).toLocaleString("en-IN")} + 18% GST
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
                    options={[
                      ...cityColleges.map((c) => ({ value: c.id, label: `${c.initials}\u00A0\u00A0•\u00A0\u00A0${c.name}` })),
                      ...(individualId
                        ? [{ value: individualId, label: "Not from a college (Individual)" }]
                        : []),
                    ]}
                  />
                )}
              />
            )}
          </Field>
          <Field label="Full name" error={errors.name?.message}>
            <Input {...register("name")} />
          </Field>
          <Field label="Mobile number" error={errors.phone?.message}>
            <Input
              {...register("phone")}
              inputMode="numeric"
              placeholder="10-digit mobile"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Age" error={errors.age?.message}>
              <Input {...register("age", { valueAsNumber: true })} type="number" inputMode="numeric" />
            </Field>
            <Field label="Gender" error={errors.gender?.message}>
              <Controller
                control={control}
                name="gender"
                render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select">
                        {(value: string | null) =>
                          value
                            ? value[0].toUpperCase() + value.slice(1)
                            : "Select"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="female">Female</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>

          <Field
            label="Referred by a YCC Partner / Co-Partner?"
            error={errors.referredByPartnerId?.message}
          >
            <Controller
              control={control}
              name="referredByPartnerId"
              render={({ field }) => (
                <SearchableSelect
                  value={field.value}
                  onChange={(v) => field.onChange(v ?? "")}
                  placeholder="Search by name or code..."
                  emptyText="No match found."
                  options={partnerOptions.map((o) => ({
                    value: o.id,
                    label: o.name,
                    sublabel: `${o.type === "campus" ? "YCC Partner" : "YCC Co-Partner"}${o.team_code ? ` · ${o.team_code}` : ""}`,
                    searchText: o.team_code ?? undefined,
                  }))}
                />
              )}
            />
            {partnerOptions.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                No approved Partners found yet.
              </p>
            ) : null}
          </Field>
        </CardContent>
      </Card>

      <Button type="submit" className="w-full h-12 text-base font-semibold" disabled={isSubmitting}>
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 shrink-0 animate-spin" /> Submitting...
          </>
        ) : (
          "Continue to payment"
        )}
      </Button>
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
