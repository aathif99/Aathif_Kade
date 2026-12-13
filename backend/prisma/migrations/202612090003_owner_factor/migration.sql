-- Once the owner has a verified factor, Auth clients cannot add a replacement
-- factor or remove the existing one. Recovery requires a trusted SQL operator.
CREATE TABLE "OwnerEnrollment" ("ownerId" text PRIMARY KEY REFERENCES "Profile"(id), digest text NOT NULL, expires timestamp(3) NOT NULL);
ALTER TABLE "OwnerEnrollment" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "OwnerEnrollment" FROM PUBLIC;
DO $$ BEGIN IF EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "OwnerEnrollment" FROM anon,authenticated; END IF; END $$;
CREATE FUNCTION public.spices_owner_factor_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid;
BEGIN
 IF TG_OP='DELETE' THEN uid:=OLD.user_id; ELSE uid:=NEW.user_id; END IF;
 PERFORM id FROM public."Profile" WHERE id=uid::text AND role='ADMIN' FOR UPDATE;
 IF FOUND AND NOT (session_user='postgres' AND coalesce(current_setting('spices.mfa_recovery',true),'')='allowed') THEN
   IF TG_OP='INSERT' THEN
     DELETE FROM public."OwnerEnrollment" WHERE "ownerId"=uid::text AND expires>now() AND digest=encode(sha256(convert_to(NEW.friendly_name,'UTF8')),'hex');
     IF NOT FOUND THEN RAISE EXCEPTION 'Trusted owner enrollment required'; END IF;
   END IF;
   IF TG_OP='DELETE' AND OLD.status::text='verified' THEN RAISE EXCEPTION 'Trusted MFA recovery required'; END IF;
   IF TG_OP<>'DELETE' AND EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=uid AND f.status::text='verified' AND f.id<>NEW.id) THEN RAISE EXCEPTION 'An owner authenticator is already enrolled'; END IF;
   IF TG_OP='UPDATE' AND OLD.status::text='verified' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.user_id<>OLD.user_id OR NEW.secret IS DISTINCT FROM OLD.secret) THEN RAISE EXCEPTION 'Trusted MFA recovery required'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.spices_owner_factor_guard() FROM PUBLIC;
DO $$ BEGIN IF to_regclass('auth.mfa_factors') IS NOT NULL THEN
 CREATE TRIGGER spices_protect_owner_factor BEFORE INSERT OR UPDATE OR DELETE ON auth.mfa_factors FOR EACH ROW EXECUTE FUNCTION public.spices_owner_factor_guard();
END IF; END $$;
ALTER TABLE "Notification" ADD COLUMN "emailSentAt" TIMESTAMP(3);
CREATE INDEX pending_notification_email ON "Notification"(created) WHERE "emailSentAt" IS NULL;
DO $$ BEGIN
 IF to_regclass('storage.buckets') IS NOT NULL THEN
   INSERT INTO storage.buckets(id,name,public) VALUES('customer-avatars','customer-avatars',false) ON CONFLICT(id) DO NOTHING;
   IF EXISTS(SELECT FROM storage.buckets WHERE id='customer-avatars' AND public) THEN
     RAISE EXCEPTION 'The customer-avatars bucket must be private';
   END IF;
   CREATE POLICY spices_private_avatars ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
     USING (bucket_id <> 'customer-avatars') WITH CHECK (bucket_id <> 'customer-avatars');
 END IF;
END $$;

