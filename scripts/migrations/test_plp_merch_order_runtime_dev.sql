-- Run after 20261122170000_plp_merch_order_runtime_dev.sql on Supabase DEV.
-- All profile, product, variant, and order fixtures are rolled back.
-- State transitions: disabled rejects submissions; unready catalogs cannot open; a merch-capable admin
-- may open only after an owner-controlled catalog transfer and readiness pass; closing disables future
-- submissions; order submit/replay/rejection preserve one submitted row and its event. All fixtures roll back.
BEGIN;
DO $test$
DECLARE
  v_now double precision:=date_part('epoch',clock_timestamp())*1000;
  v_token_subject text:='user_plp_merch_order_contract';
  v_other_subject text:='user_plp_merch_order_other';
  v_admin_token text:=repeat('a',64);
  v_unprivileged_admin_token text:=repeat('b',64);
  v_admin_id text;
  v_unprivileged_admin_id text;
  v_order_number text;
  v_preview jsonb;
  v_result jsonb;
  v_rejected boolean:=false;
  v_error_message text;
  v_product_id text;
  v_source_run uuid;
  v_variant_id text:='merchProductVariants:supabase-order-contract';
  v_order_request jsonb;
BEGIN
  IF NOT has_function_privilege('authenticated','public.plp_submit_merch_order_v1(jsonb)','EXECUTE')
    OR has_function_privilege('anon','public.plp_submit_merch_order_v1(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Order submit function grants are not restricted to authenticated';
  END IF;
  IF (SELECT enabled FROM plp_app.merch_order_runtime_controls WHERE singleton) IS DISTINCT FROM false
    OR (SELECT catalog_authority_transferred FROM plp_app.merch_order_runtime_controls
      WHERE singleton) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Merch order and catalog authority controls must default off';
  END IF;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"user_plp_merch_order_contract","role":"authenticated"}',true);
  BEGIN
    PERFORM public.plp_submit_merch_order_v1('{}'::jsonb);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_error_message:=SQLERRM;
  END;
  IF v_error_message IS DISTINCT FROM 'merch_orders_disabled'
    OR (SELECT count(*) FROM plp_domain.merch_orders)<>0 THEN
    RAISE EXCEPTION 'Disabled order runtime accepted a request';
  END IF;
  v_preview:=public.plp_merch_checkout_preview_v1('[]'::jsonb);
  IF v_preview->>'orderingMode'<>'disabled' THEN
    RAISE EXCEPTION 'Disabled order runtime exposed an open checkout';
  END IF;

  INSERT INTO plp_app.admins(username,password_hash,salt,iterations,label)
    VALUES('merch-order-'||left(gen_random_uuid()::text,8),repeat('a',64),repeat('0',32),1,'Merch Order QA')
    RETURNING id INTO v_admin_id;
  INSERT INTO plp_app.admin_access(admin_id,role,status,permissions)
    VALUES(v_admin_id,'admin','active',ARRAY['merch']);
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
    VALUES(encode(sha256(convert_to(v_admin_token,'UTF8')),'hex'),v_admin_id,(v_now+3600000)::bigint);
  INSERT INTO plp_app.admins(username,password_hash,salt,iterations,label)
    VALUES('merch-view-'||left(gen_random_uuid()::text,8),repeat('b',64),repeat('0',32),1,'Merch View QA')
    RETURNING id INTO v_unprivileged_admin_id;
  INSERT INTO plp_app.admin_access(admin_id,role,status,permissions)
    VALUES(v_unprivileged_admin_id,'admin','active',ARRAY['dashboard']);
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
    VALUES(encode(sha256(convert_to(v_unprivileged_admin_token,'UTF8')),'hex'),
      v_unprivileged_admin_id,(v_now+3600000)::bigint);

  v_rejected:=false;
  BEGIN
    PERFORM public.plp_merch_ordering_admin_v1(
      v_unprivileged_admin_token,'getMerchOrderingReadiness','{}'::jsonb
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN v_rejected:=true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Admin without merch capability read ordering readiness'; END IF;
  v_result:=public.plp_merch_ordering_admin_v1(
    v_admin_token,'getMerchOrderingReadiness','{}'::jsonb
  );
  IF v_result->>'ready'<>'false' THEN RAISE EXCEPTION 'Unready merch snapshot was reported ready'; END IF;
  v_rejected:=false;
  BEGIN
    PERFORM public.plp_merch_ordering_admin_v1(
      v_admin_token,'setMerchOrderingMode','{"orderingMode":"request_order"}'::jsonb
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_rejected:=true;
  END;
  IF NOT v_rejected OR (SELECT enabled FROM plp_app.merch_order_runtime_controls WHERE singleton) IS TRUE THEN
    RAISE EXCEPTION 'Unready merch catalog was opened';
  END IF;

  SELECT convex_id,source_run_id INTO v_product_id,v_source_run
    FROM plp_domain.merch_products ORDER BY sort_order,convex_id LIMIT 1;
  IF v_product_id IS NULL THEN RAISE EXCEPTION 'No staged merch product fixture'; END IF;
  INSERT INTO plp_domain.profiles(
    convex_id,clerk_user_id,display_name,whatsapp_name,ingame_nickname,ingame_nickname_display,
    mobile_legend_id,main_role,current_rank,province,city_or_regency,reason_to_join,culture_consent,
    member_status,moderation_status,participation_status,allow_notifications,calendar_connected,
    registration_mode,created_at_ms,updated_at_ms
  ) VALUES(
    'profiles:supabase-order-contract',v_token_subject,'Order Test','081234567890','Order Test',
    'Order Test','ml-qa-100','Roam','Mythic','Jawa Barat','Bandung','Ingin ikut komunitas.',true,
    'verified_member','normal','active',true,false,'solo',v_now,v_now
  );
  UPDATE plp_domain.merch_products SET status='available',is_visible=true,archived_at_ms=NULL,
    is_orderable=true,price_amount=150000
    WHERE convex_id=v_product_id;
  UPDATE plp_domain.merch_settings SET source_mode='managed',ordering_mode='disabled';
  INSERT INTO plp_domain.merch_product_variants(
    convex_id,product_id,sku,name,size_label,color_label,price_amount,is_active,sort_order,
    created_at_ms,updated_at_ms,source_run_id,record_origin,source_payload
  ) VALUES(
    v_variant_id,v_product_id,'PLP-QA-M','QA Jersey M','M',NULL,NULL,true,0,
    v_now,v_now,v_source_run,'supabase_write',jsonb_build_object('_id',v_variant_id,'productId',v_product_id)
  );
  v_result:=public.plp_merch_ordering_admin_v1(
    v_admin_token,'getMerchOrderingReadiness','{}'::jsonb
  );
  IF v_result->>'ready'<>'false' OR v_result->>'catalogAuthorityTransferred'<>'false' THEN
    RAISE EXCEPTION 'Supabase ordering became ready before catalog authority transfer';
  END IF;
  v_rejected:=false;
  BEGIN
    PERFORM public.plp_merch_ordering_admin_v1(
      v_admin_token,'setMerchOrderingMode','{"orderingMode":"request_order"}'::jsonb
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_rejected:=true;
  END;
  IF NOT v_rejected OR (SELECT enabled FROM plp_app.merch_order_runtime_controls
      WHERE singleton) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Order readiness bypassed the catalog authority transfer fence';
  END IF;
  UPDATE plp_app.merch_order_runtime_controls SET enabled=true WHERE singleton;
  v_error_message:=NULL;
  BEGIN
    PERFORM public.plp_submit_merch_order_v1('{}'::jsonb);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_error_message:=SQLERRM;
  END;
  v_preview:=public.plp_merch_checkout_preview_v1(jsonb_build_array(
    jsonb_build_object('variantId',v_variant_id,'quantity',1)
  ));
  IF v_error_message IS DISTINCT FROM 'merch_orders_disabled'
    OR v_preview->>'orderingMode'<>'disabled'
    OR (SELECT count(*) FROM plp_domain.merch_orders)<>0 THEN
    RAISE EXCEPTION 'Order runtime ignored the catalog authority transfer fence';
  END IF;
  UPDATE plp_app.merch_order_runtime_controls SET enabled=false WHERE singleton;
  -- Simulate the separate owner-controlled migration that transfers catalog write authority.
  UPDATE plp_app.merch_order_runtime_controls SET catalog_authority_transferred=true WHERE singleton;
  v_result:=public.plp_merch_ordering_admin_v1(
    v_admin_token,'getMerchOrderingReadiness','{}'::jsonb
  );
  IF v_result->>'ready'<>'true' OR (v_result->>'pricedVariantCount')::integer<>1 THEN
    RAISE EXCEPTION 'Ready merch catalog was not reported accurately';
  END IF;
  v_result:=public.plp_merch_ordering_admin_v1(
    v_admin_token,'setMerchOrderingMode','{"orderingMode":"request_order"}'::jsonb
  );
  IF v_result->>'ok'<>'true' OR v_result->>'orderingMode'<>'request_order'
    OR (SELECT enabled FROM plp_app.merch_order_runtime_controls WHERE singleton) IS DISTINCT FROM true
    OR (SELECT ordering_mode FROM plp_domain.merch_settings LIMIT 1)<>'request_order'
    OR (SELECT count(*) FROM plp_app.admin_audit_logs
      WHERE actor_admin_id=v_admin_id AND action='merch_ordering_mode_changed')<>1 THEN
    RAISE EXCEPTION 'Authorized admin did not open the ready merch request flow';
  END IF;
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub',v_token_subject,'role','authenticated')::text,true);

  v_preview:=public.plp_merch_checkout_preview_v1(jsonb_build_array(
    jsonb_build_object('variantId',v_variant_id,'quantity',2)
  ));
  IF v_preview->>'ok'<>'true' OR (v_preview->>'subtotal')::numeric<>300000
    OR v_preview->>'currency'<>'IDR' THEN
    RAISE EXCEPTION 'Order preview did not resolve server-side price and totals';
  END IF;

  v_order_request:=jsonb_build_object(
    'lines',jsonb_build_array(jsonb_build_object('variantId',v_variant_id,'quantity',2)),
    'contactName','Member One','contactPhone','081234567890','customerNote','Hubungi sore hari.',
    'idempotencyKey','supabase-order-contract-key'
  );
  v_result:=public.plp_submit_merch_order_v1(v_order_request);
  v_order_number:=v_result->>'orderNumber';
  IF v_result->>'created'<>'true' OR v_order_number IS NULL THEN
    RAISE EXCEPTION 'Order submission did not create an order';
  END IF;
  IF (SELECT status FROM plp_domain.merch_orders WHERE order_number=v_order_number)
      IS DISTINCT FROM 'submitted'
    OR (SELECT count(*) FROM plp_domain.merch_order_events event
      JOIN plp_domain.merch_orders order_row ON order_row.convex_id=event.order_id
      WHERE order_row.order_number=v_order_number AND event.event_type='order_submitted')<>1 THEN
    RAISE EXCEPTION 'Valid submission did not persist its submitted state and event';
  END IF;
  v_rejected:=false;
  BEGIN
    PERFORM public.plp_submit_merch_order_v1(v_order_request||jsonb_build_object(
      'ownerSubject',v_other_subject,'priceAmount',1
    ));
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_rejected:=true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Client-supplied owner or price was accepted'; END IF;
  v_result:=public.plp_submit_merch_order_v1(v_order_request);
  IF v_result->>'created'<>'false' OR v_result->>'orderNumber' IS DISTINCT FROM v_order_number
    OR (SELECT count(*) FROM plp_domain.merch_orders WHERE owner_subject=v_token_subject)<>1 THEN
    RAISE EXCEPTION 'idempotency replay created a second order';
  END IF;

  v_result:=public.plp_my_merch_order_v1(v_order_number);
  IF v_result->>'orderNumber' IS DISTINCT FROM v_order_number
    OR jsonb_array_length(v_result->'items')<>1
    OR (v_result->'items'->0->>'unitPriceAmount')::numeric<>150000
    OR v_result?'ownerSubject' THEN
    RAISE EXCEPTION 'Own order receipt is missing safe readback fields';
  END IF;
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub',v_other_subject,'role','authenticated')::text,true);
  IF public.plp_my_merch_order_v1(v_order_number) IS NOT NULL THEN
    RAISE EXCEPTION 'Cross-owner order read was allowed';
  END IF;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub',v_token_subject,'role','authenticated')::text,true);
  UPDATE plp_domain.profiles SET member_status='pending_review'
    WHERE clerk_user_id=v_token_subject;
  v_rejected:=false;
  BEGIN
    PERFORM public.plp_submit_merch_order_v1(v_order_request||jsonb_build_object(
      'idempotencyKey','ineligible-profile-contract-key'
    ));
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_rejected:=true;
  END;
  IF NOT v_rejected OR (SELECT count(*) FROM plp_domain.merch_orders)<>1 THEN
    RAISE EXCEPTION 'Ineligible profile created a merch order';
  END IF;

  v_result:=public.plp_merch_ordering_admin_v1(
    v_admin_token,'setMerchOrderingMode','{"orderingMode":"disabled"}'::jsonb
  );
  IF v_result->>'ok'<>'true' OR (SELECT enabled FROM plp_app.merch_order_runtime_controls
      WHERE singleton) IS DISTINCT FROM false
    OR (SELECT ordering_mode FROM plp_domain.merch_settings LIMIT 1)<>'disabled'
    OR (SELECT count(*) FROM plp_app.admin_audit_logs
      WHERE actor_admin_id=v_admin_id AND action='merch_ordering_mode_changed')<>2 THEN
    RAISE EXCEPTION 'Admin close did not disable ordering and persist audit evidence';
  END IF;

  IF has_table_privilege('anon','plp_domain.merch_orders','SELECT')
    OR has_table_privilege('authenticated','plp_domain.merch_orders','SELECT')
    OR has_table_privilege('authenticated','plp_domain.merch_order_items','SELECT') THEN
    RAISE EXCEPTION 'Merch order data is directly readable from the private schema';
  END IF;
END
$test$;
ROLLBACK;
