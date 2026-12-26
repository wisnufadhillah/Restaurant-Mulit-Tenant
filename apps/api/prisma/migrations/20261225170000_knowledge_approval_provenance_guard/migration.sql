DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM knowledge_document_revisions r
    JOIN knowledge_documents d ON d.tenant_id = r.tenant_id AND d.id = r.document_id
    WHERE d.is_demo = FALSE
      AND (r.status = 'published' OR r.approved_at IS NOT NULL)
      AND (r.approved_by IS NULL OR r.approval_reference IS NULL OR trim(r.approval_reference) = '' OR r.approved_by LIKE 'owner-demo-%' OR r.approval_reference LIKE 'owner-demo-%')
  ) THEN
    RAISE EXCEPTION 'Non-demo knowledge contains placeholder approval provenance; obtain a real owner review before migration';
  END IF;
END;
$$;
