-- Partner Program applications now collect a city, and college became
-- optional on the form (college_id is already nullable). Nullable because
-- applications submitted before this have no city; "required on new
-- applications" and the allowed list are enforced in
-- src/lib/validations/partner-program.ts.
alter table partner_program_applications add column if not exists city text;
