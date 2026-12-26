CREATE INDEX knowledge_documents_tenant_id_last_reviewed_id_idx
  ON knowledge_documents (tenant_id, last_reviewed DESC, id ASC);
