-- All payment writes must pass through audited database RPCs.
-- SECURITY DEFINER functions perform the writes after validating the active administrator,
-- locking the obligation/payment row, and recording the audit event.

DROP POLICY IF EXISTS payments_insert_admin ON public.payments;
DROP POLICY IF EXISTS payments_update_admin ON public.payments;

REVOKE INSERT, UPDATE ON TABLE public.payments FROM anon, authenticated;

REVOKE ALL ON FUNCTION public.fn_register_payment(uuid, numeric, text, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_register_payment(uuid, numeric, text, date, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_annul_payment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_annul_payment(uuid, text) TO authenticated;
