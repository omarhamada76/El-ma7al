-- Allow reallocating barn debt to barns owned by any client.
CREATE OR REPLACE VIEW public.barn_debt_movements WITH (security_invoker = true) AS
SELECT l.id AS line_id, r.id AS reallocation_id, r.client_id, r.source_barn_id AS barn_id,
       r.source_cycle_id AS cycle_id, r.source_name AS barn_name, l.target_name AS other_barn_name,
       -l.amount AS delta, r.created_at, r.created_by, r.notes
FROM public.barn_debt_reallocations r JOIN public.barn_debt_reallocation_lines l ON l.reallocation_id = r.id
UNION ALL
SELECT l.id, r.id, tb.client_id, l.target_barn_id, l.target_cycle_id, l.target_name, r.source_name,
       l.amount, r.created_at, r.created_by, r.notes
FROM public.barn_debt_reallocations r
JOIN public.barn_debt_reallocation_lines l ON l.reallocation_id = r.id
JOIN public.barns tb ON tb.id = l.target_barn_id;

CREATE OR REPLACE FUNCTION public.create_barn_debt_reallocation(p_source bigint, p_payload jsonb, p_actor text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  src barns%ROWTYPE;
  prev barn_debt_reallocations%ROWTYPE;
  target jsonb;
  target_id bigint;
  target_name text;
  target_ids bigint[] := '{}';
  new_names text[] := '{}';
  balance numeric;
  total numeric := 0;
  amount numeric;
  operation_id bigint;
  request_uuid uuid;
BEGIN
  IF jsonb_typeof(p_payload->'targets') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'اختر عنبراً واحداً على الأقل' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_payload->'targets') = 0 OR jsonb_array_length(p_payload->'targets') > 100 THEN
    RAISE EXCEPTION 'عدد العنابر يجب أن يكون بين 1 و100' USING ERRCODE = '22023';
  END IF;
  request_uuid := (p_payload->>'request_id')::uuid;
  IF request_uuid IS NULL OR nullif(p_actor,'') IS NULL THEN
    RAISE EXCEPTION 'بيانات العملية غير مكتملة' USING ERRCODE = '22023';
  END IF;
  LOCK TABLE barns, invoices, payments, barn_billing_cycles, barn_debt_reallocations, barn_debt_reallocation_lines IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO prev FROM barn_debt_reallocations WHERE request_id = request_uuid;
  IF FOUND THEN
    IF prev.source_barn_id != p_source OR prev.request_payload != p_payload OR prev.created_by != p_actor THEN
      RAISE EXCEPTION 'معرف العملية مستخدم لطلب مختلف' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('id',prev.id,'source_barn_id',p_source,'total_amount',prev.total_amount,'replayed',true);
  END IF;
  SELECT * INTO src FROM barns WHERE id = p_source;
  IF NOT FOUND THEN RAISE EXCEPTION 'العنبر غير موجود' USING ERRCODE = '22023'; END IF;
  balance := barn_current_debt(p_source);
  IF balance <= 0 THEN RAISE EXCEPTION 'لا توجد مديونية موجبة لإحلالها' USING ERRCODE = '22023'; END IF;
  IF (p_payload->>'expected_balance') IS NULL OR balance != (p_payload->>'expected_balance')::numeric THEN
    RAISE EXCEPTION 'تغير رصيد العنبر؛ أعد تحميل الرصيد وراجع التوزيع' USING ERRCODE = '40001';
  END IF;
  FOR target IN SELECT value FROM jsonb_array_elements(p_payload->'targets') LOOP
    IF coalesce(target->>'amount','') !~ '^[0-9]+(\.[0-9]{1,4})?$' THEN
      RAISE EXCEPTION 'المبلغ غير صالح؛ استخدم حتى 4 منازل عشرية' USING ERRCODE = '22023';
    END IF;
    amount := (target->>'amount')::numeric;
    IF amount <= 0 OR amount > 99999999.9999 THEN
      RAISE EXCEPTION 'كل مبلغ يجب أن يكون موجباً وفي النطاق المسموح' USING ERRCODE = '22023';
    END IF;
    IF (target ? 'barn_id') = (target ? 'new_barn') THEN
      RAISE EXCEPTION 'اختر عنبراً موجوداً أو أدخل عنبراً جديداً' USING ERRCODE = '22023';
    END IF;
    IF target ? 'barn_id' THEN
      target_id := (target->>'barn_id')::bigint;
      IF target_id = p_source OR target_id = ANY(target_ids) OR NOT EXISTS (
        SELECT 1 FROM barns WHERE id = target_id
      ) THEN RAISE EXCEPTION 'العنبر المستلم غير صالح أو مكرر' USING ERRCODE = '22023'; END IF;
      target_ids := array_append(target_ids,target_id);
    ELSE
      target_name := btrim(target->'new_barn'->>'name');
      IF coalesce(target_name,'') = '' OR length(target_name) > 200 OR lower(target_name) = ANY(new_names)
        OR EXISTS (SELECT 1 FROM barns WHERE client_id = src.client_id AND lower(btrim(name)) = lower(target_name)) THEN
        RAISE EXCEPTION 'اسم العنبر الجديد مطلوب ويجب ألا يكون مكرراً' USING ERRCODE = '22023';
      END IF;
      new_names := array_append(new_names,lower(target_name));
    END IF;
    total := total + amount;
  END LOOP;
  IF total != balance THEN RAISE EXCEPTION 'مجموع التوزيع يجب أن يساوي مديونية العنبر بالكامل' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(p_payload->>'notes','')) > 2000 THEN RAISE EXCEPTION 'الملاحظات طويلة جداً' USING ERRCODE = '22023'; END IF;
  INSERT INTO barn_debt_reallocations(client_id,source_barn_id,source_cycle_id,source_name,total_amount,notes,created_by,request_id,request_payload)
  VALUES(src.client_id,p_source,(SELECT id FROM barn_billing_cycles WHERE barn_id=p_source AND ended_at IS NULL ORDER BY id DESC LIMIT 1),
    src.name,total,coalesce(p_payload->>'notes',''),p_actor,request_uuid,p_payload) RETURNING id INTO operation_id;
  FOR target IN SELECT value FROM jsonb_array_elements(p_payload->'targets') LOOP
    IF target ? 'barn_id' THEN
      target_id := (target->>'barn_id')::bigint;
    ELSE
      INSERT INTO barns(client_id,name,initial_debt) VALUES(src.client_id,btrim(target->'new_barn'->>'name'),0) RETURNING id INTO target_id;
    END IF;
    INSERT INTO barn_debt_reallocation_lines(reallocation_id,target_barn_id,target_cycle_id,target_name,amount,balance_before)
    SELECT operation_id,target_id,(SELECT id FROM barn_billing_cycles WHERE barn_id=target_id AND ended_at IS NULL ORDER BY id DESC LIMIT 1),
      name,(target->>'amount')::numeric,barn_current_debt(target_id) FROM barns WHERE id=target_id;
  END LOOP;
  RETURN jsonb_build_object('id',operation_id,'source_barn_id',p_source,'total_amount',total,'replayed',false);
END $$;

CREATE OR REPLACE FUNCTION public.check_barn_reallocation() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE op bigint; r barn_debt_reallocations%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'barn_debt_reallocations' THEN op := NEW.id; ELSE op := NEW.reallocation_id; END IF;
  SELECT * INTO r FROM barn_debt_reallocations WHERE id = op;
  IF r.total_amount != coalesce((SELECT sum(amount) FROM barn_debt_reallocation_lines WHERE reallocation_id=op),0)
    OR EXISTS (SELECT 1 FROM barn_debt_reallocation_lines l JOIN barns b ON b.id=l.target_barn_id
      WHERE l.reallocation_id=op AND b.id=r.source_barn_id) THEN
    RAISE EXCEPTION 'عملية إحلال غير متوازنة';
  END IF;
  RETURN NULL;
END $$;
