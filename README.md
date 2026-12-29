# A Wish Upon a Star — Lantern Box

The page is a static GitHub Pages frontend. Shared boxes, private photos, and timed opening are handled by Supabase. Invite links can add wishes; only the separate owner link can read the wishes, and only after the opening time.

## Connect Supabase

1. Create a Supabase project.
2. Open **SQL Editor** and run [`supabase/setup.sql`](supabase/setup.sql). It creates the box and wish tables, enables row level security, and creates a private photo bucket.
3. Install the Supabase CLI, sign in, link the project, and deploy the function:

   ```powershell
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase functions deploy wishbox
   ```

   The function uses Supabase's server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment values. Keep the service role key in Supabase; never place it in this repository or in `index.html`.

4. In `index.html`, set `SUPABASE_URL` to the project's URL and `SUPABASE_ANON_KEY` to the browser-safe anon or publishable key from the Supabase API settings. These two values are public; the Edge Function checks the private owner and invite tokens.
5. Commit and push the updated `index.html` to `main`. GitHub Pages will publish it.

## How the links work

- Creating a box makes an owner link and a separate invite link.
- The owner link contains an unguessable secret in its URL fragment. Keep it private; it is the key to the box and cannot be recovered if lost.
- The invite link lets people add a name, wish, and optional JPG, PNG, or WebP photo. It cannot read the box.
- Wishes and photos stay in a private Supabase bucket. The Edge Function only returns the collection and short-lived photo links to the owner after the opening time.
- This flow does not use email or put wishes in browser LocalStorage.

