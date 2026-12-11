// Where Chalo syncs to. Leave the URL empty and sync stays off (everything
// still works, in this browser only).
//
// None of this is secret. The anon key is public by design: on its own it
// can do nothing, and the database's row-level security (supabase/schema.sql)
// lets a signed-in person read and write only their own row.
//
// About the password: it's deliberately weak (yes, hunter2), and with the
// email below public it can be guessed by anyone who bothers to try. I know,
// and that's fine: this is a side project, the password only keeps random
// passers-by out, and the worst a guesser can do is read or overwrite one
// row of weekend plans (keep a backup from Settings). Supabase checks the
// password on its server and limits sign-in attempts, so it can't be
// cracked offline from this code.

export const SUPABASE_URL = ''; // e.g. 'https://abcdefghijkl.supabase.co'
export const SUPABASE_ANON_KEY = ''; // Project Settings -> API -> anon public
export const SYNC_EMAIL = ''; // your one account; leave empty to type it at sign-in

export const syncConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
