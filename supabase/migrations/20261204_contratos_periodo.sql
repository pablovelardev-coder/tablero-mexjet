-- Periodo anual vigente y costos vigentes de cada contrato (4-dic-2026).
-- Las llena Claude (sesiones y la tarea nocturna) desde Cobranza / MexJet Suite; la app solo lee.
alter table public.contratos
  add column if not exists periodo_inicio date,
  add column if not exists horas_periodo numeric,
  add column if not exists horas_voladas_periodo numeric,
  add column if not exists periodo_al date,
  add column if not exists directo_vigente_usd_h numeric,
  add column if not exists directo_vigente_anio int,
  add column if not exists anualidad_ultima_usd numeric,
  add column if not exists anualidad_ultima_periodo text;
comment on column public.contratos.periodo_inicio is 'Inicio del periodo anual vigente según documento (si es null la app lo calcula por aniversario de inicio)';
comment on column public.contratos.horas_periodo is 'Horas que da el contrato por periodo anual (documento o sistema)';
comment on column public.contratos.horas_voladas_periodo is 'Horas voladas en el periodo vigente, tal cual el sistema o Cobranza; fecha de corte en periodo_al';
comment on column public.contratos.directo_vigente_usd_h is 'Costo directo / tarifa por hora vigente (con el ajuste anual ya aplicado)';
comment on column public.contratos.anualidad_ultima_usd is 'Importe de la última anualidad (sin IVA); anualidad_ultima_periodo dice cuál y si ya se facturó';
