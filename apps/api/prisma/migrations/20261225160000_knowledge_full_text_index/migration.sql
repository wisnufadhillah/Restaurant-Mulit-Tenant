CREATE INDEX knowledge_chunks_search_vector_gin
  ON knowledge_chunks USING GIN (to_tsvector('simple', text));
