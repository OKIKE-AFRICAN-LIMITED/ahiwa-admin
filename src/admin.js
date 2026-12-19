// What the admin app reads and changes. Every call goes to the shared
// database, which checks that the signed-in person is an admin who has
// passed their two-step code (private.is_admin() in the public repo's
// supabase/migrations), so nothing here works for anyone else.

import { DESIGN_BUCKET, PHOTO_BUCKET, SITE_URL, supabase } from './supabase.js'
import { billboardPhoto } from './image.js'
import { friendlyError } from './util.js'

function client() {
  return supabase
}

// The public site reads the market fresh on each visit, so nothing to reload here.
async function reloadMarket() {}

function check({ data, error }) {
  if (error) throw new Error(friendlyError(error))
  return data
}

// Everything the admin page shows, in one go.
export async function loadAdminData() {
  const db = client()
  const [people, shops, bookings, stalls, sections, streets, streetNames, waitlist, billboards, adRequests, activity] = await Promise.all([
    db.rpc('admin_people'),
    db
      .from('shops')
      .select('id, owner_id, owner_name, stall_id, name, category, color, whatsapp, status, is_sample, created_at, products(count)')
      .order('created_at', { ascending: false }),
    db
      .from('stall_bookings')
      .select('id, stall_id, shop_id, seller_id, status, price_paid, starts_at, ends_at, created_at')
      .order('created_at', { ascending: false }),
    db.from('stalls').select('id, section_id, side, tier, monthly_price, is_bookable, is_entrance').order('id'),
    db
      .from('sections')
      .select('id, name, status, created_by, request_note, creation_fee, review_note, reviewed_at, created_at')
      .order('created_at', { ascending: false }),
    db.from('streets').select('id, section_id, default_name, monthly_price, is_nameable').order('id'),
    db
      .from('street_names')
      .select(
        'id, street_id, sponsor_id, display_name, monthly_price, billing_months, discount_percent, amount_due, status, payment_ref, starts_at, ends_at, review_note, created_at',
      )
      .order('created_at', { ascending: false }),
    db.from('waitlist').select('id, email, name, interest, city, created_at').order('created_at', { ascending: false }),
    db.from('billboards').select('id, headline, body, cta, link, image_path, color, is_on, sort_order, updated_at').order('sort_order'),
    db
      .from('billboard_requests')
      .select('id, user_id, spot_id, business_name, whatsapp, link, note, image_path, start_date, end_date, status, review_note, reviewed_by, reviewed_at, created_at')
      .order('created_at', { ascending: false })
      .limit(300),
    db.from('admin_log').select('id, at, admin_id, action, target_table, target_id, changes').order('at', { ascending: false }).limit(200),
  ])
  const ads = check(adRequests)
  const signed = ads.length
    ? await db.storage.from(DESIGN_BUCKET).createSignedUrls(
        ads.map((r) => r.image_path),
        60 * 60,
      )
    : { data: [] }
  return {
    people: check(people),
    shops: check(shops).map((s) => ({ ...s, productCount: s.products?.[0]?.count ?? 0 })),
    bookings: check(bookings),
    stalls: check(stalls),
    sections: check(sections),
    streets: check(streets),
    streetNames: check(streetNames),
    waitlist: check(waitlist),
    adRequests: ads.map((r, i) => ({ ...r, imageUrl: signed.data?.[i]?.signedUrl ?? '' })),
    activity: check(activity),
    billboards: check(billboards).map((b) => ({
      ...b,
      imageUrl: !b.image_path
        ? ''
        : b.image_path.startsWith('/billboards/')
          ? `${SITE_URL}${b.image_path}`
          : db.storage.from(PHOTO_BUCKET).getPublicUrl(b.image_path).data.publicUrl,
    })),
  }
}

// Approve or turn down a business's billboard request, or take an approved one down.
// action: 'approve', 'reject' or 'remove'.
export async function reviewBillboardRequest(id, action, note = '') {
  check(await client().rpc('review_billboard_request', { p_id: id, p_action: action, p_note: note.trim().slice(0, 300) }))
}

export async function reviewSection(sectionId, approve, note = '') {
  check(await client().rpc('review_section', { p_section_id: sectionId, p_approve: approve, p_note: note }))
}

export async function reviewStreetName(id, approve, paymentRef = '', note = '') {
  check(
    await client().rpc('review_street_name', {
      p_id: id,
      p_approve: approve,
      p_payment_ref: paymentRef.trim() || null,
      p_note: note,
    }),
  )
}

// Open or close a stall for booking, or change its monthly price (naira, 0 = free).
export async function updateStall(stallId, patch) {
  const row = {}
  if (patch.isBookable !== undefined) row.is_bookable = !!patch.isBookable
  if (patch.monthlyPrice !== undefined) {
    const price = Math.round(Number(patch.monthlyPrice))
    if (!Number.isFinite(price) || price < 0) throw new Error('Type a price of 0 or more.')
    row.monthly_price = price
  }
  const data = check(await client().from('stalls').update(row).eq('id', stallId).select('id'))
  if (!data?.length) throw new Error('That stall wasn’t changed. Try signing in again.')
  await reloadMarket()
}

// Show, hide or suspend a shop. Hidden and suspended shops leave the market.
export async function setShopStatus(shopId, status) {
  if (!['active', 'hidden', 'suspended'].includes(status)) throw new Error('Unknown shop status.')
  const data = check(await client().from('shops').update({ status }).eq('id', shopId).select('id'))
  if (!data?.length) throw new Error('That shop wasn’t changed. Try signing in again.')
  await reloadMarket()
}

// Change what naming a street costs per month, or stop it being named.
export async function updateStreet(streetId, patch) {
  const row = {}
  if (patch.isNameable !== undefined) row.is_nameable = !!patch.isNameable
  if (patch.monthlyPrice !== undefined) {
    const price = Math.round(Number(patch.monthlyPrice))
    if (!Number.isFinite(price) || price < 0) throw new Error('Type a price of 0 or more.')
    row.monthly_price = price
  }
  const data = check(await client().from('streets').update(row).eq('id', streetId).select('id'))
  if (!data?.length) throw new Error('That street wasn’t changed. Try signing in again.')
}

// Change what a billboard shows, or switch it on or off.
export async function updateBillboard(id, patch) {
  const row = {}
  if (patch.headline !== undefined) row.headline = patch.headline.trim().slice(0, 40)
  if (patch.body !== undefined) row.body = patch.body.trim().slice(0, 90)
  if (patch.cta !== undefined) row.cta = patch.cta.trim().slice(0, 40)
  if (patch.link !== undefined) {
    const link = patch.link.trim()
    if (link && !/^https:\/\/\S+$/.test(link)) throw new Error('A link must start with https:// and have no spaces.')
    row.link = link || null
  }
  if (patch.color !== undefined) {
    if (!/^#[0-9a-fA-F]{6}$/.test(patch.color)) throw new Error('Pick a colour.')
    row.color = patch.color
  }
  if (patch.isOn !== undefined) row.is_on = !!patch.isOn
  if (patch.imagePath !== undefined) row.image_path = patch.imagePath || null
  const data = check(await client().from('billboards').update(row).eq('id', id).select('id'))
  if (!data?.length) throw new Error('That billboard wasn’t changed. Try signing in again.')
  await reloadMarket()
}

// Puts a picture on a billboard in place of the painted board. The picture is
// cropped to the board's shape and saved in the admin's own photo folder.
export async function setBillboardPicture(id, file) {
  const db = client()
  const { data: userData } = await db.auth.getUser()
  const uid = userData?.user?.id
  if (!uid) throw new Error('Please sign in again.')
  const blob = await billboardPhoto(file)
  const path = `${uid}/billboard-${id}-${Date.now()}.jpg`
  const up = await db.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (up.error) throw new Error(friendlyError(up.error))
  try {
    await updateBillboard(id, { imagePath: path })
  } catch (err) {
    await db.storage.from(PHOTO_BUCKET).remove([path])
    throw err
  }
}

// The waitlist as a CSV file, for a spreadsheet or a mailing tool.
export function waitlistCsv(rows) {
  const esc = (v) => {
    let s = String(v ?? '')
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}` // stops spreadsheets running it as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [['email', 'name', 'interest', 'city', 'joined'].join(',')]
  for (const r of rows) lines.push([r.email, r.name, r.interest, r.city, r.created_at].map(esc).join(','))
  return lines.join('\n')
}
