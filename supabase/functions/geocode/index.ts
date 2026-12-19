// Edge Function «geocode» (Supabase, Deno). Λογική: ./handler.ts και ./address.ts.
// Secrets της function (Dashboard → Edge Functions → Secrets, ΠΟΤΕ στο git):
//   GEOAPIFY_API_KEY — το κλειδί του παρόχου (docs: PR «Χάρτης», ενότητα «Τι πρέπει να ρυθμιστεί»).
// Το SUPABASE_URL και τα μυστικά κλειδιά τα δίνει το ίδιο το Supabase (ίδια επιλογή κλειδιού με τη delete-account).
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handle } from './handler.ts';
import { adminKey } from '../delete-account/handler.ts';

const { key, kind } = adminKey(name => Deno.env.get(name));
console.log(JSON.stringify({ event: 'geocode-start', key: kind, provider: Deno.env.get('GEOAPIFY_API_KEY') ? 'set' : 'missing' }));
const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(req => handle(req, { admin, fetch, apiKey: Deno.env.get('GEOAPIFY_API_KEY') ?? '' }));
