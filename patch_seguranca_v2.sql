-- ==============================================================================
-- PATCH DE SEGURANÇA v2 - SUPABASE RLS
-- CityMap Hub - Mapeador Urbano & CRM
-- ==============================================================================
-- O que este script faz:
--   1. Fecha TODO acesso sem login (role "anon") às tabelas do sistema.
--   2. Só usuários logados E aprovados leem/gravam dados.
--   3. Mantém a hierarquia: master vê tudo; supervisor vê a equipe; agente vê
--      só a própria carteira.
--   4. Impede que um usuário comum se promova (role/status) ou mude a carteira
--      (assigned_to) de um lead.
--   5. Cria automaticamente o pedido de acesso (system_users "pending") quando
--      alguém se cadastra, mesmo com confirmação de e-mail ligada.
--
-- Scripts Python (scraper / fichário) passam a usar a chave secreta
-- (service_role / sb_secret_...) via variável de ambiente SUPABASE_SERVICE_KEY.
-- Essa chave ignora o RLS e NUNCA deve ir para o site nem para o GitHub.
--
-- Pode rodar mais de uma vez (idempotente).
-- Como aplicar: Supabase > SQL Editor > New query > colar tudo > Run.
-- ==============================================================================


-- ------------------------------------------------------------------------------
-- 0. FUNÇÕES AUXILIARES (SECURITY DEFINER: leem system_users sem cair no RLS)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_role TEXT;
BEGIN
    SELECT role INTO v_role FROM public.system_users WHERE id = auth.uid() LIMIT 1;
    RETURN COALESCE(v_role, 'agent');
END;
$$;

-- Mantém a regra atual (role master/admin ou o e-mail do dono do sistema).
CREATE OR REPLACE FUNCTION public.is_master_user()
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_role TEXT; v_status TEXT; v_email TEXT;
BEGIN
    IF auth.uid() IS NULL THEN RETURN FALSE; END IF;

    SELECT role, status INTO v_role, v_status FROM public.system_users WHERE id = auth.uid();
    IF v_role IN ('master', 'admin') AND v_status = 'approved' THEN
        RETURN TRUE;
    END IF;

    SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
    RETURN lower(coalesce(v_email, '')) = 'filipe.piani@gmail.com';
END;
$$;

-- Usuário logado com cadastro aprovado (ou master).
CREATE OR REPLACE FUNCTION public.is_approved_user()
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
    IF public.is_master_user() THEN RETURN TRUE; END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.system_users
        WHERE id = auth.uid() AND status = 'approved'
    );
END;
$$;

-- IDs dos agentes da equipe do supervisor logado.
CREATE OR REPLACE FUNCTION public.my_team_ids()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id FROM public.system_users WHERE supervisor_id = auth.uid();
$$;

-- ------------------------------------------------------------------------------
-- 1. GARANTIR RLS LIGADO E LIMPAR TODAS AS POLÍTICAS ANTIGAS
--    (inclui as anônimas do schema.sql e do patch_seguranca_supabase.sql)
-- ------------------------------------------------------------------------------
ALTER TABLE public.leads             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_users      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cnpj_leads        ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT policyname, tablename FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('leads', 'lead_interactions', 'system_users', 'cnpj_leads')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
    END LOOP;
END $$;

-- Segunda barreira: o papel anônimo perde até a permissão de tabela.
REVOKE ALL ON public.leads, public.lead_interactions, public.system_users, public.cnpj_leads FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leads, public.lead_interactions, public.system_users, public.cnpj_leads TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.lead_interactions_id_seq TO authenticated;


-- ------------------------------------------------------------------------------
-- 2. LEADS
-- ------------------------------------------------------------------------------
CREATE POLICY "leads_select_hierarquia"
ON public.leads FOR SELECT TO authenticated
USING (
    (SELECT public.is_master_user())
    OR ((SELECT public.is_approved_user()) AND (
        assigned_to = (SELECT auth.uid())
        OR assigned_supervisor_id = (SELECT auth.uid())
        OR assigned_to IN (SELECT public.my_team_ids())
    ))
);

-- Novo lead: qualquer aprovado pode criar (o trigger abaixo põe na carteira dele).
CREATE POLICY "leads_insert_aprovados"
ON public.leads FOR INSERT TO authenticated
WITH CHECK ((SELECT public.is_approved_user()));

CREATE POLICY "leads_update_hierarquia"
ON public.leads FOR UPDATE TO authenticated
USING (
    (SELECT public.is_master_user())
    OR ((SELECT public.is_approved_user()) AND (
        assigned_to = (SELECT auth.uid())
        OR assigned_supervisor_id = (SELECT auth.uid())
        OR assigned_to IN (SELECT public.my_team_ids())
    ))
)
WITH CHECK (
    (SELECT public.is_master_user())
    OR ((SELECT public.is_approved_user()) AND (
        assigned_to = (SELECT auth.uid())
        OR assigned_supervisor_id = (SELECT auth.uid())
        OR assigned_to IN (SELECT public.my_team_ids())
    ))
);

CREATE POLICY "leads_delete_master"
ON public.leads FOR DELETE TO authenticated
USING ((SELECT public.is_master_user()));

-- Só o master distribui carteira. Para os demais:
--   * lead novo vai para a carteira de quem criou;
--   * em edição, os campos de carteira ficam como estavam.
-- Scripts com a chave secreta e o SQL Editor (auth.uid() nulo) não são afetados.
CREATE OR REPLACE FUNCTION public.leads_protect_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR public.is_master_user() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.assigned_to := auth.uid();
        NEW.assigned_supervisor_id := CASE
            WHEN public.current_user_role() = 'supervisor' THEN auth.uid()
            ELSE (SELECT supervisor_id FROM public.system_users WHERE id = auth.uid())
        END;
        NEW.assigned_by := 'auto';
        NEW.assigned_at := timezone('utc'::text, now());
    ELSE
        NEW.assigned_to            := OLD.assigned_to;
        NEW.assigned_supervisor_id := OLD.assigned_supervisor_id;
        NEW.assigned_by            := OLD.assigned_by;
        NEW.assigned_at            := OLD.assigned_at;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_protect_assignment ON public.leads;
CREATE TRIGGER trg_leads_protect_assignment
    BEFORE INSERT OR UPDATE ON public.leads
    FOR EACH ROW EXECUTE FUNCTION public.leads_protect_assignment();


-- ------------------------------------------------------------------------------
-- 3. LEAD_INTERACTIONS (histórico)
-- ------------------------------------------------------------------------------
-- Vê o histórico de leads que já pode ver (o RLS de leads vale dentro do EXISTS).
CREATE POLICY "historico_select"
ON public.lead_interactions FOR SELECT TO authenticated
USING (
    (SELECT public.is_master_user())
    OR ((SELECT public.is_approved_user()) AND (
        user_id = (SELECT auth.uid())
        OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_interactions.lead_id)
    ))
);

-- Só grava em nome próprio.
CREATE POLICY "historico_insert"
ON public.lead_interactions FOR INSERT TO authenticated
WITH CHECK (public.is_approved_user() AND user_id = auth.uid());

CREATE POLICY "historico_delete_master"
ON public.lead_interactions FOR DELETE TO authenticated
USING (public.is_master_user());


-- ------------------------------------------------------------------------------
-- 4. SYSTEM_USERS (cadastro e aprovação)
-- ------------------------------------------------------------------------------
CREATE POLICY "usuarios_select"
ON public.system_users FOR SELECT TO authenticated
USING (
    id = auth.uid()
    OR public.is_master_user()
    OR supervisor_id = auth.uid()
);

-- Pedido de acesso: só para si mesmo, como agente pendente (master pode tudo).
CREATE POLICY "usuarios_insert"
ON public.system_users FOR INSERT TO authenticated
WITH CHECK (
    public.is_master_user()
    OR (id = auth.uid() AND role = 'agent' AND status = 'pending' AND supervisor_id IS NULL)
);

-- Pode atualizar a própria linha (só nome, o trigger trava o resto) ou, se master, qualquer uma.
CREATE POLICY "usuarios_update"
ON public.system_users FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.is_master_user())
WITH CHECK (id = auth.uid() OR public.is_master_user());

CREATE POLICY "usuarios_delete_master"
ON public.system_users FOR DELETE TO authenticated
USING (public.is_master_user());

-- Quem não é master não muda cargo, status, supervisor, aprovação nem e-mail.
CREATE OR REPLACE FUNCTION public.system_users_protect_fields()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR public.is_master_user() THEN
        RETURN NEW;
    END IF;
    NEW.id            := OLD.id;
    NEW.email         := OLD.email;
    NEW.role          := OLD.role;
    NEW.status        := OLD.status;
    NEW.supervisor_id := OLD.supervisor_id;
    NEW.approved_by   := OLD.approved_by;
    NEW.approved_at   := OLD.approved_at;
    NEW.created_at    := OLD.created_at;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_system_users_protect_fields ON public.system_users;
CREATE TRIGGER trg_system_users_protect_fields
    BEFORE UPDATE ON public.system_users
    FOR EACH ROW EXECUTE FUNCTION public.system_users_protect_fields();

-- Cadastro novo em auth.users já cria o pedido "pending".
-- (Com confirmação de e-mail ligada, o signUp não tem sessão e o site não consegue gravar.)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_is_owner BOOLEAN := lower(coalesce(NEW.email, '')) = 'filipe.piani@gmail.com';
BEGIN
    INSERT INTO public.system_users (id, email, full_name, status, role, created_at)
    VALUES (
        NEW.id,
        coalesce(NEW.email, ''),
        coalesce(NEW.raw_user_meta_data->>'full_name', ''),
        CASE WHEN v_is_owner THEN 'approved' ELSE 'pending' END,
        CASE WHEN v_is_owner THEN 'master'   ELSE 'agent'   END,
        coalesce(NEW.created_at, timezone('utc'::text, now()))
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- Nunca bloquear o cadastro por causa disso; o login refaz o pedido.
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_system_users ON auth.users;
CREATE TRIGGER on_auth_user_created_system_users
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Quem já se cadastrou antes deste patch e ficou sem linha em system_users.
INSERT INTO public.system_users (id, email, full_name, status, role, created_at)
SELECT u.id, coalesce(u.email, ''), coalesce(u.raw_user_meta_data->>'full_name', ''),
       'pending', 'agent', u.created_at
FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.system_users s WHERE s.id = u.id)
ON CONFLICT (id) DO NOTHING;

-- Antes deste patch dava para gravar qualquer e-mail em system_users.
-- O e-mail verdadeiro é sempre o do login (auth.users).
UPDATE public.system_users s
SET email = u.email
FROM auth.users u
WHERE u.id = s.id AND u.email IS NOT NULL AND s.email IS DISTINCT FROM u.email;

-- Garante que o dono continua master aprovado. Confere pelo login (auth.users), nunca
-- pelo e-mail escrito em system_users, que podia ser forjado.
UPDATE public.system_users s
SET role = 'master', status = 'approved'
FROM auth.users u
WHERE u.id = s.id AND lower(u.email) = 'filipe.piani@gmail.com';


-- ------------------------------------------------------------------------------
-- 5. CNPJ_LEADS (base da Receita / Fichário)
-- ------------------------------------------------------------------------------
-- O "(SELECT ...)" faz a checagem rodar uma vez por consulta, e não uma vez por linha.
CREATE POLICY "cnpj_select_aprovados"
ON public.cnpj_leads FOR SELECT TO authenticated
USING ((SELECT public.is_approved_user()));

CREATE POLICY "cnpj_escrita_master"
ON public.cnpj_leads FOR ALL TO authenticated
USING ((SELECT public.is_master_user()))
WITH CHECK ((SELECT public.is_master_user()));


-- ------------------------------------------------------------------------------
-- 6. TEMPO REAL: garante as tabelas na publicação (o Realtime respeita o RLS acima)
-- ------------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;
    FOREACH t IN ARRAY ARRAY['leads', 'lead_interactions', 'system_users', 'cnpj_leads'] LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        END IF;
    END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';


-- ------------------------------------------------------------------------------
-- 7. CONFERÊNCIA: deve listar só políticas "TO authenticated", nenhuma "anon"
-- ------------------------------------------------------------------------------
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('leads', 'lead_interactions', 'system_users', 'cnpj_leads')
ORDER BY tablename, cmd;
