-- Locks the platform's demo artist. Its old password was written in the
-- public code, so it gets a new random one that nobody was ever shown (only
-- this one-way hash exists). Changing the hash also signs out anyone who is
-- signed in to it. Touches only that one demo account; no other artist.
UPDATE "Artist"
SET "passwordHash" = '$2b$10$3RHqots38jYDU.LzCOmJ3u.DAlh6/fwq0mEcnSB1GhtnFWG3l552C'
WHERE "slug" = 'demo-artist' AND "email" = 'demo@example.com';
