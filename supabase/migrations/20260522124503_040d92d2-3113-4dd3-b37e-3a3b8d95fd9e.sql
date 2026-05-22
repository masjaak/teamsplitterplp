
CREATE TABLE public.mabar_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_title TEXT NOT NULL DEFAULT 'Mabar Pak Login Pak',
  mabar_time TEXT NOT NULL DEFAULT '21.00 WIB',
  registration_deadline TEXT NOT NULL DEFAULT '20.50 WIB',
  max_players INTEGER NOT NULL DEFAULT 50,
  form_status TEXT NOT NULL DEFAULT 'Open',
  admin_note TEXT NOT NULL DEFAULT 'Isi data sesuai role utama biar split team lebih rapi.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.mabar_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view mabar settings"
  ON public.mabar_settings FOR SELECT USING (true);

CREATE POLICY "Anyone can insert mabar settings"
  ON public.mabar_settings FOR INSERT WITH CHECK (true);

CREATE POLICY "Anyone can update mabar settings"
  ON public.mabar_settings FOR UPDATE USING (true) WITH CHECK (true);

CREATE TRIGGER mabar_settings_set_updated_at
  BEFORE UPDATE ON public.mabar_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.mabar_settings DEFAULT VALUES;
