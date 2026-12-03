alter table public.book_designs
  add column if not exists backdrop text not null default 'none' check (backdrop in ('none','karaoke')),
  add column if not exists font text not null default 'default' check (font in ('default','clean','serif'));
