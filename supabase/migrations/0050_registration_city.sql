-- City on every event registration, and tag the existing colleges as Surat so
-- the forms can show only the selected city's colleges.
alter table registrations add column if not exists city text;
alter table individual_free_registrations add column if not exists city text;
alter table school_tournament_registrations add column if not exists city text;
update colleges set city = 'Surat' where is_public and city is null and name <> 'Individual';
