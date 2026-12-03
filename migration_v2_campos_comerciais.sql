-- ==============================================================================
-- CITYMAP HUB - MIGRAÇÃO v2: CAMPOS COMERCIAIS NOS LEADS
-- Adiciona à tabela public.leads os dois campos que o app-v2 grava por lead:
--   * lost_reason            -> motivo da perda (quando crm_stage = 'rejected')
--   * card_monthly_revenue_k -> faturamento estimado no cartão, em R$ mil por mês
--                               (faixas usadas no app: 10, 30, 60, 120, 250; NULL = não sei)
--
-- É seguro rodar mais de uma vez (IF NOT EXISTS). Não altera nenhum dado existente
-- e não muda as políticas de acesso (RLS) da tabela.
--
-- Enquanto esta migração não for aplicada, o app-v2 continua funcionando:
-- ele detecta que as colunas não existem e guarda esses dois campos só no aparelho.
-- ==============================================================================
-- Instruções:
-- 1. Abra o painel do seu Supabase (https://app.supabase.com)
-- 2. No menu lateral esquerdo, vá em "SQL Editor" -> "New query"
-- 3. Cole TODO este script e clique no botão verde "RUN"
-- ==============================================================================

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS lost_reason TEXT;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS card_monthly_revenue_k INTEGER;

-- Faturamento não pode ser negativo
DO $$
BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_card_monthly_revenue_k_check CHECK (card_monthly_revenue_k IS NULL OR card_monthly_revenue_k >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN public.leads.lost_reason IS 'Motivo da perda do lead (preenchido quando crm_stage = rejected)';
COMMENT ON COLUMN public.leads.card_monthly_revenue_k IS 'Faturamento estimado no cartão, em R$ mil por mês (faixa informada pelo vendedor)';

-- Índice para o relatório de motivos de perda
CREATE INDEX IF NOT EXISTS idx_leads_lost_reason ON public.leads (lost_reason) WHERE lost_reason IS NOT NULL;

-- Faz a API do Supabase (PostgREST) enxergar as colunas novas imediatamente
NOTIFY pgrst, 'reload schema';

-- Conferência: deve listar as duas colunas
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'leads'
  AND column_name IN ('lost_reason', 'card_monthly_revenue_k');
