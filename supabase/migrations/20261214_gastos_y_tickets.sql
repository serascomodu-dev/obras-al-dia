-- Gastos (tickets) por obra y fotos de los tickets. Aplicada en Supabase el 14/12/2026.
create table public.gastos (
  id text primary key,
  owner uuid default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.gastos enable row level security;
create policy gastos_select_propias on public.gastos for select to authenticated using ((select auth.uid()) = owner);
create policy gastos_insert_propias on public.gastos for insert to authenticated with check ((select auth.uid()) = owner);
create policy gastos_update_propias on public.gastos for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
create policy gastos_delete_propias on public.gastos for delete to authenticated using ((select auth.uid()) = owner);
create index gastos_owner_idx on public.gastos(owner);
create trigger gastos_updated_at before update on public.gastos for each row execute function public.tocar_updated_at();
alter publication supabase_realtime add table public.gastos;

create or replace function public.parchear(tabla text, fila text, cambio jsonb)
 returns void language plpgsql set search_path to ''
as $function$
begin
  if tabla not in ('obras','eventos','config','gastos') then raise exception 'tabla no válida'; end if;
  execute format('update public.%I set data = data || $1 where id = $2', tabla) using cambio, fila;
end $function$;

-- fotos: bucket privado, cada usuario en su carpeta <uid>/
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tickets', 'tickets', false, 5242880, array['image/jpeg','image/png','image/webp']);
create policy tickets_select_propios on storage.objects for select to authenticated using (bucket_id = 'tickets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy tickets_insert_propios on storage.objects for insert to authenticated with check (bucket_id = 'tickets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy tickets_update_propios on storage.objects for update to authenticated using (bucket_id = 'tickets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy tickets_delete_propios on storage.objects for delete to authenticated using (bucket_id = 'tickets' and (storage.foldername(name))[1] = (select auth.uid())::text);
