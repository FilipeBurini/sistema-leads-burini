-- ==============================================================================
-- CITYMAP HUB - CRIAR E EXCLUIR USUÁRIOS PELO PAINEL ADMINISTRATIVO
-- ==============================================================================
-- Como aplicar: Supabase -> SQL Editor -> New query -> cole TODO este arquivo -> RUN.
-- Pode rodar mais de uma vez sem problema.
--
-- Só quem é Master (ou a chave de serviço, usada pelos scripts locais) consegue chamar
-- estas funções. O usuário criado já entra com e-mail confirmado e acesso liberado.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Quem está chamando pode administrar usuários?
CREATE OR REPLACE FUNCTION public.pode_administrar_usuarios()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(auth.role() = 'service_role', false) OR coalesce(public.is_master_user(), false);
$$;

-- ------------------------------------------------------------------------------
-- CRIAR USUÁRIO (login + cadastro na equipe)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_user(
  p_email TEXT,
  p_password TEXT,
  p_full_name TEXT DEFAULT '',
  p_role TEXT DEFAULT 'agent',
  p_supervisor_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, auth
AS $$
DECLARE
  v_id UUID := gen_random_uuid();
  v_email TEXT := lower(trim(p_email));
  v_quem TEXT;
BEGIN
  IF NOT public.pode_administrar_usuarios() THEN
    RAISE EXCEPTION 'Apenas usuários Master podem criar usuários.' USING ERRCODE = '42501';
  END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'E-mail inválido.';
  END IF;
  IF length(coalesce(p_password, '')) < 8 THEN
    RAISE EXCEPTION 'A senha precisa ter pelo menos 8 caracteres.';
  END IF;
  IF p_role NOT IN ('master', 'supervisor', 'agent') THEN
    RAISE EXCEPTION 'Cargo inválido.';
  END IF;
  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION 'Já existe um usuário com este e-mail.';
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', coalesce(p_full_name, '')),
    now(), now(), '', '', '', ''
  );

  INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  VALUES (
    gen_random_uuid(), v_id::text, v_id,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );

  SELECT email INTO v_quem FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.system_users (id, email, full_name, status, role, supervisor_id, approved_by, approved_at)
  VALUES (
    v_id, v_email, coalesce(p_full_name, ''), 'approved', p_role,
    CASE WHEN p_role = 'agent' THEN p_supervisor_id END,
    coalesce(v_quem, 'master'), now()
  )
  ON CONFLICT (id) DO UPDATE SET status = 'approved', role = EXCLUDED.role,
    full_name = EXCLUDED.full_name, supervisor_id = EXCLUDED.supervisor_id;

  RETURN v_id;
END;
$$;

-- ------------------------------------------------------------------------------
-- EXCLUIR USUÁRIO (apaga o login; os leads dele ficam, só perdem o vínculo)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF NOT public.pode_administrar_usuarios() THEN
    RAISE EXCEPTION 'Apenas usuários Master podem excluir usuários.' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Você não pode excluir o seu próprio usuário.';
  END IF;

  SELECT role INTO v_role FROM public.system_users WHERE id = p_user_id;
  IF v_role IN ('master', 'admin') AND (
       SELECT count(*) FROM public.system_users
       WHERE role IN ('master', 'admin') AND status = 'approved' AND id <> p_user_id) = 0 THEN
    RAISE EXCEPTION 'Este é o último Master do sistema e não pode ser excluído.';
  END IF;

  -- agentes que respondiam a este supervisor ficam sem supervisor
  UPDATE public.system_users SET supervisor_id = NULL WHERE supervisor_id = p_user_id;
  DELETE FROM public.system_users WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;
END;
$$;

-- Ninguém anônimo chama; usuários logados chamam e a própria função confere se é Master.
REVOKE ALL ON FUNCTION public.admin_create_user(TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_user(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pode_administrar_usuarios() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_user(TEXT, TEXT, TEXT, TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pode_administrar_usuarios() TO authenticated, service_role;
