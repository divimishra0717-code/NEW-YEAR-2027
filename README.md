# A Wish Upon a Star — Lantern Box

The public page is hosted on GitHub Pages and connected to the Supabase project. Supabase stores wish boxes and private photos. Invite links can add wishes; the separate owner link can read them only after the opening time.

## Current setup

- The public Supabase project URL and publishable key are configured in `index.html`. A publishable key is intended for browser use. Never add a secret or service-role key to the website or repository.
- The database schema is versioned in [`supabase/migrations/20261229190000_wish_boxes.sql`](supabase/migrations/20261229190000_wish_boxes.sql). The connected GitHub integration tracks the `main` branch.
- The Edge Function is in [`supabase/functions/wishbox/index.ts`](supabase/functions/wishbox/index.ts) and is deployed to the connected project. JWT verification is disabled at the gateway because the function validates the private owner and invite tokens itself.
- [`supabase/setup.sql`](supabase/setup.sql) is available for a manual setup in another Supabase project.

## Deploying function changes

After changing the function source, deploy it to the Supabase project with the Supabase CLI:

```powershell
supabase login
supabase link --project-ref hdblosjyjlxalpymytgm
supabase functions deploy wishbox
```

The deployed function uses Supabase's server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment values. Keep those in Supabase; never place the service-role key in this repository or in `index.html`.

## How the links work

- Creating a box makes a private owner link and a separate invite link.
- Keep the owner link private. Anyone who has it can read the wishes after the box opens.
- The invite link lets people add a name, wish, and optional JPG, PNG, or WebP photo. It cannot read the box.
- Wishes and photos stay in a private Supabase bucket. The function only returns the collection and short-lived photo links to the owner after the opening time.
- Wishes are not saved in browser LocalStorage and are not sent by email.
