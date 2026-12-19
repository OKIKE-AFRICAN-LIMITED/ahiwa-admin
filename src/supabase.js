// The market database (Supabase), the same one the public shop site uses.
// The address and publishable key are public by design; the database's own
// rules decide what each signed-in person may read or change. Admin powers
// need an admin account that has passed its two-step code (see the billboard
// requests migration in the public repo: private.is_admin()).
import { createClient } from '@supabase/supabase-js'

const env = import.meta.env ?? {}
const url = env.VITE_SUPABASE_URL || 'https://bslsgrmzfrngivbnjptd.supabase.co'
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_boGlVPfQuP2uXidUbq_Y7A_bCAZ_4bL'

export const SITE_URL = (env.VITE_SITE_URL || 'https://ahiwa-murex.vercel.app').replace(/\/$/, '')
export const PHOTO_BUCKET = 'product-images'
export const DESIGN_BUCKET = 'billboard-designs'

export const supabase = createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    // kept apart from the shop site's sign-in, even on the same browser
    storageKey: 'ahiwa-admin-auth',
  },
})
