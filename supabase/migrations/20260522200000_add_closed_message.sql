-- Admin registration control: add closed_message to mabar_settings.
-- The existing mabar_settings table already covers the other required fields:
--   - form_status         (Open / Closed)
--   - max_players
--   - registration_deadline (free-text "HH.MM WIB")
--   - mabar_time            (free-text "HH.MM WIB" — used as Match Time)
-- Only closed_message is missing.

ALTER TABLE public.mabar_settings
  ADD COLUMN IF NOT EXISTS closed_message TEXT NOT NULL
    DEFAULT 'Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.';

-- Defensive backfill for any pre-existing row (column has default, but be explicit).
UPDATE public.mabar_settings
SET closed_message = 'Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.'
WHERE closed_message IS NULL OR closed_message = '';
