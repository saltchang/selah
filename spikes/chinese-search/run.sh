#!/usr/bin/env bash
# Measures three ways to search Chinese lyrics in PostgreSQL 18. See README.md.
set -euo pipefail

PG_BIN=${PG_BIN:?Set PG_BIN to the bin directory of PostgreSQL 18}
PORT=${PORT:-55432}
RUNS=${RUNS:-50}
cd "$(dirname "$0")"
WORK="$PWD/.run"
rm -rf "$WORK"
mkdir -p "$WORK/bench"

"$PG_BIN/initdb" -D "$WORK/data" -U postgres -A trust --encoding=UTF8 --locale=C \
  --locale-provider=builtin --builtin-locale=C.UTF-8 >/dev/null
"$PG_BIN/pg_ctl" -D "$WORK/data" -l "$WORK/postgres.log" -w \
  -o "-p $PORT -k '' -c listen_addresses=127.0.0.1" start >/dev/null
trap '"$PG_BIN/pg_ctl" -D "$WORK/data" -m fast stop >/dev/null' EXIT

psql() { "$PG_BIN/psql" -h 127.0.0.1 -p "$PORT" -U postgres -X -q -v ON_ERROR_STOP=1 "$@"; }

# search_c uses the libc C locale. search_builtin uses the builtin C.UTF-8 locale.
psql -d postgres -c "create database search_c template template0 encoding 'UTF8' locale_provider libc locale 'C'"
psql -d postgres -c "create database search_builtin template template0 encoding 'UTF8' locale_provider builtin builtin_locale 'C.UTF-8' locale 'C'"

for db in search_c search_builtin; do
  psql -d "$db" -f schema.sql
  psql -d "$db" -f seed.sql
  psql -d "$db" -c "create index version_lyrics_trgm on version using gin (lyrics gin_trgm_ops)"
  psql -d "$db" -c "create index version_lyrics_tokens on version using gin (search_tokens(lyrics))"
  psql -d "$db" -c "analyze"
done

echo "## Trigrams that pg_trgm extracts from 奇異恩典"
for db in search_c search_builtin; do
  printf '%s: ' "$db"
  psql -d "$db" -At -c "select show_trgm('奇異恩典')"
done

echo
echo "## Data size"
psql -d search_builtin -At -F ' ' -c "select 'works', count(*) from work union all select 'versions', count(*) from version union all select 'lyrics characters', sum(length(lyrics)) from version"
psql -d search_builtin -At -F ' ' -c "select 'trigram index', pg_size_pretty(pg_relation_size('version_lyrics_trgm')) union all select 'token index', pg_size_pretty(pg_relation_size('version_lyrics_tokens'))"

declare -A predicate=(
  [A]="lyrics ilike '%' || :'q' || '%'"
  [B]="lyrics ilike '%' || :'q' || '%'"
  [C]="search_tokens(lyrics) @@ search_query(:'q') and strpos(lower(lyrics), lower(:'q')) > 0"
)
declare -A database=([A]=search_c [B]=search_builtin [C]=search_builtin)

echo
echo "## Lyrics search: top 20 works by matching versions, $RUNS runs each"
echo "approach | query | matching versions | plan | p50 ms | p95 ms"
for q in 主 恩典 十字架 耶和華 奇異恩典 hallelujah; do
  for a in A B C; do
    db=${database[$a]}
    where=${predicate[$a]//:\'q\'/\'$q\'}
    sql="select work_id, count(*) from version where $where group by work_id order by count(*) desc, work_id limit 20;"
    matches=$(psql -d "$db" -At -c "select count(*) from version where $where")
    plan=$(psql -d "$db" -At -c "explain (costs off) $sql" | grep -oE 'Bitmap Index Scan|Seq Scan|Index Scan' | head -1)
    echo "$sql" > "$WORK/bench/q.sql"
    rm -f "$WORK"/bench/log*
    (cd "$WORK/bench" && "$PG_BIN/pgbench" -h 127.0.0.1 -p "$PORT" -U postgres -n -c 1 -t "$RUNS" -f q.sql -l --log-prefix=log "$db" >/dev/null)
    read -r p50 p95 < <(awk '{print $3/1000}' "$WORK"/bench/log* | sort -n |
      awk '{v[NR]=$1} END {printf "%.1f %.1f\n", v[int(NR*0.5)], v[int(NR*0.95)]}')
    echo "$a | $q | $matches | $plan | $p50 | $p95"
  done
done
