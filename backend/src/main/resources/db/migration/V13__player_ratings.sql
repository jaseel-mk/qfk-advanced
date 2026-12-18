-- Organiser-set 1–10 ratings used by the lineup builder to balance teams.
-- Members keep one rating across matches; guests are rated per registration.
ALTER TABLE members ADD COLUMN rating smallint CHECK (rating BETWEEN 1 AND 10);
ALTER TABLE match_registrations ADD COLUMN guest_rating smallint CHECK (guest_rating BETWEEN 1 AND 10);
