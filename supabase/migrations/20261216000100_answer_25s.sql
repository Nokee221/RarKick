-- Question timer back to 25 s (was 20 s since 20261212000600). Applied to
-- production on 2026-12-16 through the API; this file keeps the repo in step.
update public.app_config set value = '25', updated_at = now() where key = 'answer_seconds';
