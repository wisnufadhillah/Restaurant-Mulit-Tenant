UPDATE reservations SET source = 'chatbot' WHERE source = 'chat';
ALTER TABLE reservations DROP CONSTRAINT reservations_source_check;
ALTER TABLE reservations ADD CONSTRAINT reservations_source_check CHECK (source IN ('web', 'chatbot'));
