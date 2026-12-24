// Edge Function «job-push» (Supabase, Deno). Λογική: ./handler.ts και ./webpush.ts.
// Secrets της function (ΠΟΤΕ στο git): PUSH_KEY — το κλειδί των ειδοποιήσεων. Το φτιάχνει και το βάζει το tools/push/make-key.mjs (docs/push.md).
// Το SUPABASE_URL και τα μυστικά κλειδιά τα δίνει το ίδιο το Supabase (ίδια επιλογή κλειδιού με τη delete-account).
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handle } from './handler.ts';
import { vapid } from './webpush.ts';
import { adminKey } from '../delete-account/handler.ts';

const { key, kind } = adminKey(name => Deno.env.get(name));
const pushKey = await vapid(Deno.env.get('PUSH_KEY'));
console.log(JSON.stringify({ event: 'job-push-start', key: kind, push: pushKey ? 'set' : Deno.env.get('PUSH_KEY') ? 'bad' : 'missing' }));
const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
// @ts-ignore: το EdgeRuntime υπάρχει μόνο στη Supabase
const waitUntil = typeof EdgeRuntime === 'undefined' ? undefined : (work: Promise<unknown>) => EdgeRuntime.waitUntil(work);

Deno.serve(req => handle(req, { admin, fetch, vapid: pushKey, waitUntil }));
