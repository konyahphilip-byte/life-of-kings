-- Proposed only; apply to an authorized disposable database for qualification.
-- Preserve historical product rows. Their original request cannot be reconstructed from later edits.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TABLE public.m01_product_create_requests(
 shop_id uuid NOT NULL REFERENCES public.m01_shops(id),request_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES public.users(id),product_id uuid NOT NULL UNIQUE REFERENCES public.products(id),
 request_hash text NOT NULL CHECK(request_hash~'^[0-9a-f]{64}$'),created_at text NOT NULL,
 PRIMARY KEY(shop_id,request_id));
ALTER TABLE public.m01_product_create_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.m01_product_create_requests FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.m01_product_create_requests TO ecovibes_api_runtime;
CREATE POLICY runtime_read ON public.m01_product_create_requests FOR SELECT TO ecovibes_api_runtime USING(true);
CREATE POLICY runtime_append ON public.m01_product_create_requests FOR INSERT TO ecovibes_api_runtime WITH CHECK(true);
INSERT INTO public.ecovibes_schema_version(version) VALUES('20261204110000_native_create_integrity');
COMMIT;
