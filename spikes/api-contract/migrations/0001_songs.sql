create table song (
  id uuid primary key default uuidv7(),
  title text not null check (char_length(title) between 1 and 200),
  created_at timestamptz not null default now()
);
