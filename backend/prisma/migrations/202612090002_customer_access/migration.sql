ALTER TABLE "Profile" ADD CONSTRAINT profile_role CHECK (role IN ('ADMIN','FARMER','WHOLESALE_BUYER')),
 ADD CONSTRAINT normalized_identity CHECK (email=lower(trim(email)) AND username=lower(trim(username))),
 ADD CONSTRAINT privacy_acceptance CHECK (role='ADMIN' OR "acceptedAt" IS NOT NULL);
CREATE UNIQUE INDEX one_owner ON "Profile"(role) WHERE role='ADMIN';
ALTER TABLE "Inquiry" ADD CHECK(status IN ('Pending','Replied','Resolved')), ADD CHECK(role IN ('FARMER','WHOLESALE_BUYER'));
ALTER TABLE "BankAccount" ADD CHECK ("lastFour" ~ '^[0-9]{4}$');
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['Profile','BankAccount','Inquiry','InquiryMessage','ContactAccountLink','SecurityAudit','Notification'] LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',t);
   IF EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated',t); END IF;
 END LOOP;
END $$;

-- Only trusted Auth administration can provide app_metadata.portal_role.
CREATE FUNCTION public.spices_auth_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r text; m jsonb; owner_id text;
BEGIN
 IF TG_OP='UPDATE' THEN
   UPDATE public."Profile" SET email=lower(trim(NEW.email)), verified=NEW.email_confirmed_at IS NOT NULL,
   updated=now() WHERE id=NEW.id::text;
   IF OLD.email IS DISTINCT FROM NEW.email THEN
     INSERT INTO public."Notification"(id,"recipientId",kind,title,message,target)
     SELECT gen_random_uuid()::text,id,'account','Email address changed','Your verified email address has been updated.','/account/profile'
     FROM public."Profile" WHERE id=NEW.id::text AND role<>'ADMIN';
   END IF;
   RETURN NEW;
 END IF;
 -- GoTrue can assign trusted metadata in a later statement of the creation transaction.
 SELECT * INTO STRICT NEW FROM auth.users WHERE id=NEW.id;
 r:=NEW.raw_app_meta_data->>'portal_role'; m:=NEW.raw_user_meta_data;
 IF r IS NULL OR r NOT IN ('FARMER','WHOLESALE_BUYER','ADMIN') THEN RAISE EXCEPTION 'Trusted account provisioning required'; END IF;
 INSERT INTO public."Profile"(id,username,email,name,phone,role,company,verified,"acceptedAt",updated)
 VALUES(NEW.id::text,lower(trim(m->>'username')),lower(trim(NEW.email)),m->>'name',coalesce(m->>'phone',''),r,
 CASE WHEN r='WHOLESALE_BUYER' THEN coalesce(m->>'company','') ELSE '' END,NEW.email_confirmed_at IS NOT NULL,
 CASE WHEN r<>'ADMIN' THEN now() END,now());
 INSERT INTO public."SecurityAudit"(actor,subject,event) VALUES('trusted-provisioning',NEW.id::text,'role.assigned.'||r);
 IF r<>'ADMIN' THEN
 SELECT id INTO owner_id FROM public."Profile" WHERE role='ADMIN';
 IF owner_id IS NOT NULL THEN
 INSERT INTO public."Notification"(id,"recipientId",kind,title,message,target) VALUES(gen_random_uuid()::text,owner_id,'registration','New registration','A customer has registered.','/admin/users?user='||NEW.id::text);
 END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.spices_auth_profile() FROM PUBLIC;
DO $$ BEGIN
 IF to_regclass('auth.users') IS NOT NULL THEN
 CREATE CONSTRAINT TRIGGER spices_auth_created AFTER INSERT ON auth.users DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.spices_auth_profile();
 CREATE TRIGGER spices_auth_updated AFTER UPDATE OF email,email_confirmed_at ON auth.users FOR EACH ROW EXECUTE FUNCTION public.spices_auth_profile();
 END IF;
END $$;

