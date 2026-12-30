-- Run once in Supabase → SQL Editor, AFTER the version of the app with api/data.js is live.
-- It stops the public browser key from reading or changing any company's data.
-- The server's secret key (service role) is not affected. It deletes no data.

alter table public.cos_data enable row level security;
alter table public.org_subscriptions enable row level security;

-- Remove any old "allow everyone" rules.
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('cos_data', 'org_subscriptions')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

revoke all on public.cos_data from anon, authenticated;
revoke all on public.org_subscriptions from anon, authenticated;

-- Check: both rows should say true.
select relname, relrowsecurity from pg_class where relname in ('cos_data', 'org_subscriptions');
