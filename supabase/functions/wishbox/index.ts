import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const maxPhotoBytes = 4 * 1024 * 1024

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

async function tokenHash(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function cleanText(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function validPhoto(file: File | null) {
  return !file || (file.size <= maxPhotoBytes && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
}

function photoExtension(file: File) {
  return file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return reply({ error: 'Use POST for wish box requests.' }, 405)

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceKey) throw new Error('Supabase Edge Function secrets are not configured.')
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
    const multipart = request.headers.get('content-type')?.includes('multipart/form-data') ?? false
    const form = multipart ? await request.formData() : null
    const body = form ? Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === 'string')) : await request.json()
    const action = cleanText(body.action, 20)
    const photoValue = form?.get('photo')
    const photo = photoValue instanceof File && photoValue.size > 0 ? photoValue : null
    if (!validPhoto(photo)) return reply({ error: 'Use a JPG, PNG, or WebP photo under 4 MB.' }, 400)

    if (action === 'create') {
      const title = cleanText(body.title, 60)
      const name = cleanText(body.name, 40)
      const wish = cleanText(body.wish, 500)
      const color = ['purple', 'rose', 'amber'].includes(cleanText(body.color, 12)) ? cleanText(body.color, 12) : 'purple'
      const opensAtMs = Date.parse(cleanText(body.openAt, 80))
      if (!title || !name || !wish || !Number.isFinite(opensAtMs)) return reply({ error: 'Add a box name, your name, a first wish, and a valid opening time.' }, 400)

      const boxId = crypto.randomUUID()
      const ownerToken = randomToken()
      const inviteToken = randomToken()
      const { error: boxError } = await admin.from('wish_boxes').insert({
        id: boxId,
        title,
        color,
        opens_at: new Date(opensAtMs).toISOString(),
        owner_token_hash: await tokenHash(ownerToken),
        invite_token_hash: await tokenHash(inviteToken),
      })
      if (boxError) throw boxError

      let photoPath: string | null = null
      if (photo) {
        photoPath = `${boxId}/${crypto.randomUUID()}.${photoExtension(photo)}`
        const { error } = await admin.storage.from('wish-photos').upload(photoPath, new Uint8Array(await photo.arrayBuffer()), {
          contentType: photo.type,
          cacheControl: '60',
          upsert: false,
        })
        if (error) {
          await admin.from('wish_boxes').delete().eq('id', boxId)
          throw error
        }
      }
      const { error: wishError } = await admin.from('box_wishes').insert({
        id: crypto.randomUUID(),
        box_id: boxId,
        sender_name: name,
        wish_text: wish,
        photo_path: photoPath,
      })
      if (wishError) {
        if (photoPath) await admin.storage.from('wish-photos').remove([photoPath])
        await admin.from('wish_boxes').delete().eq('id', boxId)
        throw wishError
      }
      return reply({ boxId, ownerToken, inviteToken })
    }

    const boxId = cleanText(body.boxId, 50)
    const token = cleanText(body.token, 100)
    if (!boxId || !token) return reply({ error: 'This box link is incomplete.' }, 400)
    const { data: box, error: boxError } = await admin.from('wish_boxes')
      .select('id,title,color,opens_at,owner_token_hash,invite_token_hash')
      .eq('id', boxId)
      .maybeSingle()
    if (boxError) throw boxError
    if (!box) return reply({ error: 'This wish box could not be found.' }, 404)
    const suppliedHash = await tokenHash(token)
    const isOwner = suppliedHash === box.owner_token_hash
    const isInvite = suppliedHash === box.invite_token_hash

    if (action === 'meta') {
      const role = cleanText(body.role, 12)
      if ((role === 'owner' && !isOwner) || (role === 'invite' && !isInvite) || !['owner', 'invite'].includes(role)) {
        return reply({ error: 'This link does not have access to the wish box.' }, 403)
      }
      return reply({ title: box.title, color: box.color, opensAt: box.opens_at })
    }

    if (action === 'submit') {
      if (!isInvite) return reply({ error: 'Only an invite link can add a wish.' }, 403)
      if (Date.now() >= new Date(box.opens_at).getTime()) return reply({ error: 'This box is open now, so new wishes are closed.' }, 409)
      const name = cleanText(body.name, 40)
      const wish = cleanText(body.wish, 500)
      if (!name || !wish) return reply({ error: 'Add your name and a wish before sending.' }, 400)
      let photoPath: string | null = null
      if (photo) {
        photoPath = `${boxId}/${crypto.randomUUID()}.${photoExtension(photo)}`
        const { error } = await admin.storage.from('wish-photos').upload(photoPath, new Uint8Array(await photo.arrayBuffer()), {
          contentType: photo.type,
          cacheControl: '60',
          upsert: false,
        })
        if (error) throw error
      }
      const { error } = await admin.from('box_wishes').insert({ id: crypto.randomUUID(), box_id: boxId, sender_name: name, wish_text: wish, photo_path: photoPath })
      if (error) {
        if (photoPath) await admin.storage.from('wish-photos').remove([photoPath])
        throw error
      }
      return reply({ saved: true })
    }

    if (action === 'open') {
      if (!isOwner) return reply({ error: 'Only the private owner link can open this box.' }, 403)
      if (Date.now() < new Date(box.opens_at).getTime()) return reply({ error: 'This wish box is still sealed.' }, 423)
      const { data: wishes, error } = await admin.from('box_wishes')
        .select('id,sender_name,wish_text,photo_path,created_at')
        .eq('box_id', boxId)
        .order('created_at', { ascending: true })
      if (error) throw error
      const result = await Promise.all((wishes ?? []).map(async wish => {
        let photoUrl: string | null = null
        if (wish.photo_path) {
          const { data: signed, error: signError } = await admin.storage.from('wish-photos').createSignedUrl(wish.photo_path, 300)
          if (signError) throw signError
          photoUrl = signed.signedUrl
        }
        return { name: wish.sender_name, wish: wish.wish_text, createdAt: wish.created_at, photoUrl }
      }))
      return reply({ wishes: result })
    }
    return reply({ error: 'Unknown wish box action.' }, 400)
  } catch (error) {
    console.error('wishbox request failed:', error)
    return reply({ error: error instanceof Error ? error.message : 'The wish box service could not complete this request.' }, 500)
  }
})

