"use client";

import { useEffect } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  PARTNER_CITIES,
  partnerProgramApplicationUpdateSchema,
  type PartnerProgramApplicationUpdateInput,
} from "@/lib/validations/partner-program";
import type { PartnerApplicationStatus, PartnerType } from "@/lib/supabase/types";

interface PartnerProgramApplication {
  id: string;
  name: string;
  email: string | null;
  mobile: string;
  age: number | null;
  gender: string | null;
  instagram_handle: string | null;
  referred_by: string | null;
  agreed_to_terms: boolean;
  partner_type: PartnerType;
  status: PartnerApplicationStatus;
  college_id: string | null;
  city: string | null;
  created_at: string;
}

interface CollegeOption {
  id: string;
  name: string;
  initials: string;
}

export function EditPartnerProgramDialog({
  application,
  colleges,
  open,
  onOpenChange,
  onSaved,
}: {
  application: PartnerProgramApplication | null;
  colleges: CollegeOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (updated: PartnerProgramApplication) => void;
}) {
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PartnerProgramApplicationUpdateInput>({
    resolver: zodResolver(partnerProgramApplicationUpdateSchema),
  });

  useEffect(() => {
    if (!application) return;
    reset({
      name: application.name,
      email: application.email ?? "",
      mobile: application.mobile,
      age: application.age ?? undefined,
      gender: (application.gender ?? undefined) as PartnerProgramApplicationUpdateInput["gender"],
      instagramHandle: application.instagram_handle ?? "",
      collegeId: application.college_id ?? undefined,
      city: (application.city ?? undefined) as PartnerProgramApplicationUpdateInput["city"],
      referredBy: application.referred_by ?? "",
      agreedToTerms: application.agreed_to_terms,
    });
  }, [application, reset]);

  async function onSubmit(values: PartnerProgramApplicationUpdateInput) {
    if (!application) return;
    try {
      const res = await fetch(`/api/admin/partner-program/${application.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        toast.error(errorData.error ?? "Could not update application");
        return;
      }

      const data = await res.json();
      onSaved(data.application);
      toast.success("Application updated");
      onOpenChange(false);
    } catch {
      toast.error("Network error — please check your connection and try again");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit partner program application</DialogTitle>
          <DialogDescription>Update this applicant&apos;s details.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Full name" error={errors.name?.message}>
            <Input {...register("name")} />
          </Field>
          <Field label="Email" error={errors.email?.message}>
            <Input type="email" {...register("email")} />
          </Field>
          <Field label="Mobile" error={errors.mobile?.message}>
            <Input {...register("mobile")} inputMode="numeric" />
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
          <Field label="Instagram handle" error={errors.instagramHandle?.message}>
            <Input {...register("instagramHandle")} />
          </Field>
          <Field label="City" error={errors.city?.message}>
            <Controller
              control={control}
              name="city"
              render={({ field }) => (
                <Select value={field.value ?? ""} onValueChange={field.onChange}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select city" />
                  </SelectTrigger>
                  <SelectContent>
                    {PARTNER_CITIES.map((city) => (
                      <SelectItem key={city} value={city}>
                        {city}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="College (optional)" error={errors.collegeId?.message}>
            <Controller
              control={control}
              name="collegeId"
              render={({ field }) => (
                <SearchableSelect
                  value={field.value ?? null}
                  onChange={(v) => field.onChange(v ?? "")}
                  placeholder="Search for college..."
                  emptyText="No match found."
                  options={colleges.map((c) => ({ value: c.id, label: `${c.initials}\u00A0\u00A0•\u00A0\u00A0${c.name}` }))}
                />
              )}
            />
          </Field>
          <Field label="Referred by (optional)" error={errors.referredBy?.message}>
            <Input {...register("referredBy")} />
          </Field>

          <Controller
            control={control}
            name="agreedToTerms"
            render={({ field }) => (
              <div className="flex items-center gap-2.5">
                <Checkbox
                  id="edit-agreedToTerms"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  aria-invalid={!!errors.agreedToTerms}
                />
                <Label htmlFor="edit-agreedToTerms" className="font-normal">
                  Agreed to Partner Program T&amp;C
                </Label>
              </div>
            )}
          />
          {errors.agreedToTerms ? (
            <p className="text-destructive text-xs">
              {errors.agreedToTerms.message}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 shrink-0 animate-spin" /> Saving...
                </>
              ) : (
                "Save changes"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
