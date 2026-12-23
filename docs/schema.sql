CREATE TABLE public.organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  plan text DEFAULT 'free',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.team_members (
  id uuid PRIMARY KEY REFERENCES auth.users(id),
  org_id uuid REFERENCES public.organisations(id),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  role text,
  user_role text,
  is_owner boolean NOT NULL DEFAULT false,
  avatar_url text
);

CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id),
  name text NOT NULL,
  email text UNIQUE,
  status text,
  project_type text,
  monthly_rate numeric(10,2),
  start_date date,
  portal_password text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id),
  client_id uuid REFERENCES public.clients(id),
  name text NOT NULL,
  status text DEFAULT 'active',
  total_value numeric(10,2),
  deadline date,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id),
  project_id uuid REFERENCES public.projects(id),
  title text NOT NULL,
  description text,
  status text DEFAULT 'todo',
  priority text,
  assignee_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  due_date date,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.task_statuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id),
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  slug text NOT NULL,
  label text NOT NULL,
  color text,
  position integer DEFAULT 0,
  is_default boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT task_statuses_org_slug_unique UNIQUE (org_id, slug)
);

CREATE TABLE public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id),
  name text NOT NULL,
  color text,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT tags_org_name_unique UNIQUE (org_id, name)
);

CREATE TABLE public.task_tags (
  task_id uuid NOT NULL REFERENCES public.tasks(id),
  tag_id uuid NOT NULL REFERENCES public.tags(id),
  org_id uuid NOT NULL,
  PRIMARY KEY (task_id, tag_id)
);

CREATE TABLE public.project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id),
  member_id uuid NOT NULL REFERENCES public.team_members(id),
  org_id uuid NOT NULL,
  assigned_at timestamptz DEFAULT now(),
  assigned_by uuid REFERENCES public.team_members(id),
  CONSTRAINT project_members_project_member_unique UNIQUE (project_id, member_id)
);

CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id),
  client_id uuid NOT NULL REFERENCES public.clients(id),
  invoice_number text NOT NULL UNIQUE,
  amount numeric(10,2),
  status text,
  due_date date,
  pdf_url text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id),
  user_id uuid,
  author_name text,
  content text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id),
  filename text,
  file_url text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.meeting_notes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  created_by uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  title text NOT NULL,
  source text NOT NULL DEFAULT 'upload',
  file_name text,
  transcript text,
  parsed_tasks jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'converted')),
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  task_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  converted_at timestamptz,
  purged_at timestamptz
);

CREATE OR REPLACE FUNCTION public.get_org_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT tm.org_id
  FROM public.team_members AS tm
  WHERE tm.id = (SELECT auth.uid())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members AS tm
    WHERE tm.id = (SELECT auth.uid())
      AND tm.user_role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members AS tm
    WHERE tm.id = (SELECT auth.uid())
      AND tm.is_owner = true
  );
$$;

ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY clients_org_access ON public.clients FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY comments_org_access ON public.comments FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = comments.task_id AND t.org_id = (SELECT public.get_org_id())))
WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = comments.task_id AND t.org_id = (SELECT public.get_org_id())));

CREATE POLICY files_org_access ON public.files FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = files.task_id AND t.org_id = (SELECT public.get_org_id())))
WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = files.task_id AND t.org_id = (SELECT public.get_org_id())));

CREATE POLICY invoices_org_access ON public.invoices FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY meeting_notes_authenticated_org_scope ON public.meeting_notes FOR ALL TO authenticated
USING (org_id = public.get_org_id())
WITH CHECK (org_id = public.get_org_id());

CREATE POLICY owner_delete_own_org ON public.organisations FOR DELETE TO authenticated
USING (public.is_owner() AND id = (SELECT public.get_org_id()));

CREATE POLICY owner_update_own_org ON public.organisations FOR UPDATE TO authenticated
USING (public.is_owner() AND id = (SELECT public.get_org_id()))
WITH CHECK (public.is_owner() AND id = (SELECT public.get_org_id()));

CREATE POLICY read_own_org ON public.organisations FOR SELECT TO authenticated
USING (id = (SELECT public.get_org_id()));

CREATE POLICY project_members_org_access ON public.project_members FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY projects_org_access ON public.projects FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY tags_org_access ON public.tags FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY task_statuses_org_access ON public.task_statuses FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY task_tags_org_access ON public.task_tags FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY tasks_org_access ON public.tasks FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));

CREATE POLICY team_members_org_access ON public.team_members FOR ALL TO authenticated
USING (org_id = (SELECT public.get_org_id()))
WITH CHECK (org_id = (SELECT public.get_org_id()));
