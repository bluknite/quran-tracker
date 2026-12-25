-- Optional Supabase migration for UX-7 (Target Finish Date & Daily Pacing Goal)
-- Run in the Supabase SQL Editor to sync target completion dates across devices.
-- Until applied, the app automatically stores target finish dates in localStorage.

ALTER TABLE public.khatms
ADD COLUMN IF NOT EXISTS target_completion_date date;
