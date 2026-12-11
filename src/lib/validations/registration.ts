import { z } from "zod";
import { REGISTRATION_CITIES } from "@/lib/cities";

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

export const ageSchema = z
  .number({ message: "Enter a valid age" })
  .int("Enter a valid age")
  .min(1, "Enter a valid age")
  .max(119, "Enter a valid age");

export const genderSchema = z.enum(["male", "female", "other"], {
  message: "Select a gender",
});

export const emailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address")
  .max(200);

export const citySchema = z.enum(REGISTRATION_CITIES, { message: "Select your city" });

export const playerSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(100),
  // Optional so a self-registering captain can add teammates by name only —
  // the partner-driven squad flow still always supplies a real phone for
  // every member pulled from their approved roster.
  phone: phoneSchema.optional(),
});

export const teamRegistrationSchema = z.object({
  type: z.literal("team"),
  eventId: z.string().uuid(),
  city: citySchema,
  collegeId: z.string().uuid({ message: "Select your college" }),
  teamName: z.string().trim().min(2, "Team name is too short").max(100),
  // .or(z.literal("")) matches schoolRegistrationSchema's email below — an
  // optional field's default form value is "" (RHF, not undefined), and
  // without this, zod runs the email regex against that empty string and
  // rejects it, showing a false "Enter a valid email address" error on a
  // field the visitor never touched.
  captainEmail: emailSchema.optional().or(z.literal("")),
  players: z
    .array(playerSchema)
    .min(1, "Add at least one player")
    .max(30, "Too many players"),
  // Optional — who referred this team, if a YCC College Campus Partner did.
  // Currently only surfaced on the Go Goa Gone form (see
  // self-team-registration-form.tsx), but kept on the shared team schema
  // rather than a separate one since every team registration flows through
  // the same createTeamRegistration/insert path.
  referredByCollegeCampusPartnerId: z.string().uuid().optional().or(z.literal("")),
});

export const individualRegistrationSchema = z.object({
  type: z.literal("individual"),
  eventId: z.string().uuid(),
  city: citySchema,
  collegeId: z.string().uuid({ message: "Select your college" }),
  name: z.string().trim().min(2, "Name is too short").max(100),
  phone: phoneSchema,
  age: ageSchema,
  gender: genderSchema,
  referredByPartnerId: z
    .string()
    .min(1, "Select who referred you")
    .uuid("Select who referred you"),
});

// Open, self-serve individual entry (currently only Kismat Ke Khiladi ft.
// Go Goa Gone). Distinct from individualRegistrationSchema above, which is
// the quiz's partner-referred flow (age/gender + a required referrer). The
// discriminator is request-only: the row is stored as registrations.type =
// "individual" either way.
export const selfIndividualRegistrationSchema = z.object({
  type: z.literal("self_individual"),
  eventId: z.string().uuid(),
  city: citySchema,
  collegeId: z.string().uuid({ message: "Select your college" }),
  name: z.string().trim().min(2, "Name is too short").max(100),
  phone: phoneSchema,
  // "" by default in RHF (see captainEmail above), hence the .or(z.literal("")).
  email: emailSchema.optional().or(z.literal("")),
  // Optional YCC College Campus Partner who referred them. Kept for
  // historical registrations — the form itself now collects
  // referredByPromotionalPartnerId instead (see GoGoaGoneIndividualForm).
  referredByCollegeCampusPartnerId: z.string().uuid().optional().or(z.literal("")),
  // Optional YCC Promotional Partner who referred them.
  referredByPromotionalPartnerId: z.string().uuid().optional().or(z.literal("")),
});

export const registrationRequestSchema = z.discriminatedUnion("type", [
  teamRegistrationSchema,
  individualRegistrationSchema,
  selfIndividualRegistrationSchema,
]);

// Free, no-payment individual registration for school-targeted events (e.g.
// YCC Super Champs) — deliberately not part of registrationRequestSchema
// above, since it posts to its own endpoint with no payment step at all.
export const schoolRegistrationSchema = z.object({
  eventId: z.string().uuid(),
  name: z.string().trim().min(2, "Name is too short").max(100),
  email: emailSchema.optional().or(z.literal("")),
  whatsapp: phoneSchema,
  instagramHandle: z.string().trim().max(50).optional().or(z.literal("")),
  age: ageSchema,
  gender: genderSchema,
  schoolId: z.string().uuid().optional().or(z.literal("")),
  city: citySchema,
});

// Accepts either the WhatsApp number registered with or the personalized
// code printed on the certificate (e.g. "MEGH9999") — the API route tries
// both, same pattern as the general receipt lookup (unique ID or mobile).
export const schoolCertificateLookupSchema = z.object({
  query: z.string().trim().min(1, "Enter your WhatsApp number or code"),
});

// Free, no-payment, individual (no team) registration for events of type
// "individual_free" (e.g. YCC Jackpot Heist) — a college dropdown instead of
// school's. Email is optional, same as every other form.
export const individualFreeRegistrationSchema = z.object({
  eventId: z.string().uuid(),
  name: z.string().trim().min(2, "Name is too short").max(100),
  whatsapp: phoneSchema,
  email: emailSchema.optional().or(z.literal("")),
  age: ageSchema,
  gender: genderSchema,
  city: citySchema,
  collegeId: z.string().uuid().optional().or(z.literal("")),
});

// Same "WhatsApp or code" pattern as schoolCertificateLookupSchema.
export const individualFreeCertificateLookupSchema = z.object({
  query: z.string().trim().min(1, "Enter your WhatsApp number or code"),
});

export type PlayerInput = z.infer<typeof playerSchema>;
export type TeamRegistrationInput = z.infer<typeof teamRegistrationSchema>;
export type IndividualRegistrationInput = z.infer<
  typeof individualRegistrationSchema
>;
export type SelfIndividualRegistrationInput = z.infer<
  typeof selfIndividualRegistrationSchema
>;
export type RegistrationRequestInput = z.infer<
  typeof registrationRequestSchema
>;
export type SchoolRegistrationInput = z.infer<typeof schoolRegistrationSchema>;
export type SchoolCertificateLookupInput = z.infer<
  typeof schoolCertificateLookupSchema
>;
export type IndividualFreeRegistrationInput = z.infer<
  typeof individualFreeRegistrationSchema
>;
export type IndividualFreeCertificateLookupInput = z.infer<
  typeof individualFreeCertificateLookupSchema
>;
