-- 4-dic-2026: fichas de contrato digeridas (un renglón por contrato) para consultas rápidas
-- desde las sesiones de Claude y desde la pestaña Contratos de la app.
-- 🔒 Confidencial: la app solo lee si la sesión pasó por verificación en dos pasos (aal2).
-- Con la contraseña sola, la política no deja ver ningún renglón. Las sesiones de Claude y
-- las tareas usan el conector de administrador (rol de servicio) y no pasan por RLS.
create table if not exists public.contratos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  clave text not null,
  cliente text, razon_social text, ebi text, tipo text,
  matricula text, equipo text, anio_avion int, esquema text,
  participacion numeric, horas_anio numeric, horas_por_punto numeric,
  inversion_usd numeric, prenda_usd numeric, fijo_anual_usd numeric, directo_usd_h numeric,
  combustible text, anualidad text,
  inicio date, vence date, vence_estimado boolean not null default true,
  estatus text, vendedor text, ejecutiva text,
  reglas text, notas text, fuentes text,
  verificado_al date,
  actualizado timestamptz not null default now(),
  unique (user_id, clave)
);
alter table public.contratos enable row level security;

create policy contratos_mfa_select on public.contratos for select to authenticated
  using (user_id = auth.uid() and (auth.jwt() ->> 'aal') = 'aal2');
create policy contratos_mfa_insert on public.contratos for insert to authenticated
  with check (user_id = auth.uid() and (auth.jwt() ->> 'aal') = 'aal2');
create policy contratos_mfa_update on public.contratos for update to authenticated
  using (user_id = auth.uid() and (auth.jwt() ->> 'aal') = 'aal2')
  with check (user_id = auth.uid() and (auth.jwt() ->> 'aal') = 'aal2');
revoke all on public.contratos from anon;

create or replace function public.contratos_toca_actualizado() returns trigger
language plpgsql set search_path = '' as $$
begin new.actualizado := now(); return new; end; $$;
create trigger contratos_toca_actualizado_trg before update on public.contratos
for each row execute function public.contratos_toca_actualizado();
