-- Runs in each test database. The run.sh script creates the databases with different locales.
create extension if not exists pg_trgm;

create table work (
  id bigint generated always as identity primary key,
  title text not null,
  subtitle text
);

create table version (
  id bigint generated always as identity primary key,
  work_id bigint not null references work (id),
  title text not null,
  lyrics text not null
);

-- Approach C: CJK unigrams and bigrams, plus lowercase Latin words, as a tsvector without positions.
create function search_tokens(t text) returns tsvector
language sql immutable parallel safe
as $$
  with s as (select lower(t) as v)
  select coalesce(array_to_tsvector(array_agg(distinct tok)), ''::tsvector)
  from (
    select substr(s.v, i, 1) as tok
    from s, generate_series(1, length(s.v)) as i
    where substr(s.v, i, 1) ~ '[㐀-鿿豈-﫿]'
    union all
    select substr(s.v, i, 2)
    from s, generate_series(1, length(s.v) - 1) as i
    where substr(s.v, i, 2) ~ '^[㐀-鿿豈-﫿]{2}$'
    union all
    select m[1]
    from s, regexp_matches(s.v, '([a-z0-9]+)', 'g') as m
  ) as x
$$;

-- Builds the query side of approach C: the bigrams of a CJK query, or its single character.
create function search_query(q text) returns tsquery
language sql immutable parallel safe
as $$
  select coalesce(
    (select (quote_literal(lower(q)) || ':*')::tsquery where q ~* '^[a-z0-9]+$'),
    (select string_agg(quote_literal(tok), ' & ')::tsquery
     from (
       select distinct substr(lower(q), i, 2) as tok
       from generate_series(1, length(q) - 1) as i
     ) as b
     where length(q) >= 2),
    quote_literal(lower(q))::tsquery
  )
$$;
