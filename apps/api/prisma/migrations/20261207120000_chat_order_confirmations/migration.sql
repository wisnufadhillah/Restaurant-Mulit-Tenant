ALTER TABLE "orders" ADD COLUMN "confirmation_hash" TEXT;
CREATE UNIQUE INDEX "orders_confirmation_hash_key" ON "orders"("confirmation_hash");

CREATE TABLE "order_confirmations" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "chat_session_id" UUID NOT NULL,
  "nonce_hash" TEXT NOT NULL,
  "request_hash" CHAR(64) NOT NULL,
  "quote_hash" CHAR(64) NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "consumed_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_confirmations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_confirmations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "order_confirmations_tenant_id_chat_session_id_fkey" FOREIGN KEY ("tenant_id", "chat_session_id") REFERENCES "chat_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "order_confirmations_nonce_hash_key" ON "order_confirmations"("nonce_hash");
CREATE INDEX "order_confirmations_tenant_id_chat_session_id_expires_at_idx" ON "order_confirmations"("tenant_id", "chat_session_id", "expires_at");
