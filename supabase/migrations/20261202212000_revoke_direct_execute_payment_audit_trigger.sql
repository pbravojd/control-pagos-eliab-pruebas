-- This function is used only as a trigger. Application roles must not invoke it directly.
REVOKE ALL ON FUNCTION public.set_payment_annulment_audit() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_payment_annulment_audit() FROM anon, authenticated;
