BEGIN;

ALTER TABLE knowledge_documents
  ADD COLUMN category TEXT NOT NULL DEFAULT 'policy',
  ADD COLUMN is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN last_reviewed DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD CONSTRAINT knowledge_documents_category_check
    CHECK (category IN ('account', 'delivery', 'facilities', 'location', 'menu', 'payment', 'policy'));

UPDATE knowledge_documents d
SET is_demo = TRUE
FROM tenants t
WHERE t.id = d.tenant_id AND t.slug LIKE 'demo-%';

ALTER TABLE knowledge_document_revisions ADD COLUMN approved_by TEXT;
UPDATE knowledge_document_revisions
SET approved_by = 'owner-demo-1'
WHERE approved_at IS NOT NULL;

SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE knowledge_document_revisions
  ADD CONSTRAINT knowledge_revision_approval_actor_check
    CHECK ((approved_at IS NULL AND approved_by IS NULL) OR
      (approved_at IS NOT NULL AND approved_by IS NOT NULL AND length(trim(approved_by)) BETWEEN 1 AND 200)),
  ADD CONSTRAINT knowledge_revision_publish_actor_check
    CHECK (status <> 'published' OR approved_by IS NOT NULL);

CREATE OR REPLACE FUNCTION protect_approved_knowledge_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'Approved knowledge revision cannot be deleted' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.approved_at IS NOT NULL AND
    ROW(NEW.tenant_id, NEW.document_id, NEW.revision, NEW.title, NEW.content_hash, NEW.approved_hash, NEW.approved_by, NEW.approved_at, NEW.approval_reference)
    IS DISTINCT FROM ROW(OLD.tenant_id, OLD.document_id, OLD.revision, OLD.title, OLD.content_hash, OLD.approved_hash, OLD.approved_by, OLD.approved_at, OLD.approval_reference) THEN
    RAISE EXCEPTION 'Approved knowledge content is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
