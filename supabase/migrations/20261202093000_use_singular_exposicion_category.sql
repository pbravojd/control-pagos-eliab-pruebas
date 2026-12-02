ALTER TABLE public.evaluations DROP CONSTRAINT IF EXISTS evaluations_category_check;
ALTER TABLE public.evaluations ADD CONSTRAINT evaluations_category_check
CHECK (category IN ('Prácticas','Tareas','Participación','Exámenes','Exposición'));
UPDATE public.evaluations SET category='Exposición' WHERE category='Exposiciones';