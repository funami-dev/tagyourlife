-- Each code admits one new member and is removed when used.
CREATE TABLE invites (
  code TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  expires_at INTEGER NOT NULL DEFAULT ((unixepoch() + 7 * 86400) * 1000)
) STRICT;
