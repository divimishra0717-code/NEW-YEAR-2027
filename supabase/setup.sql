-- Run this once in Supabase SQL Editor for the Lantern Wish Box.
create table if not exists public.wish_boxes (
  id uuid primary key,
  title text not null check (char_length(title) between 1 and 60),
  color text not null check (color in ('purple', 'rose', 'amber')),
  opens_at timestamptz not null,
  owner_token_hash text not null unique,
  invite_token_hash text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.box_wishes (
  id uuid primary key,
  box_id uuid not null references public.wish_boxes(id) on delete cascade,
  sender_name text not null check (char_length(sender_name) between 1 and 40),
  wish_text text not null check (char_length(wish_text) between 1 and 500),
  photo_path text,
  created_at timestamptz not null default now()
);

alter table public.wish_boxes enable row level security;
alter table public.box_wishes enable row level security;

-- All reads and writes go through the Edge Function, which checks the owner/invite token.
revoke all on public.wish_boxes from anon, authenticated;
revoke all on public.box_wishes from anon, authenticated;
grant all on public.wish_boxes to service_role;
grant all on public.box_wishes to service_role;

-- Photos must never be publicly addressable. The Edge Function uploads them and only
-- creates short-lived signed URLs for the owner after the box opening time.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wish-photos', 'wish-photos', false, 4194304, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

