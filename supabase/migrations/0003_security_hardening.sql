-- 0003: pengerasan keamanan kecil (saran Supabase Security Advisor).
-- Fungsi trigger audit_log dikunci search_path-nya supaya tidak bisa "dibajak" lewat objek
-- bernama sama di skema lain. Fungsi ini hanya melempar error, jadi tidak butuh skema apa pun.
alter function public.audit_log_immutable() set search_path = '';
