# Spike: Chinese lyrics search in PostgreSQL

This spike answers one question for the Chinese full-text search row of the [decision table](https://github.com/saltchang/selah/blob/main/docs/architecture/decisions.md):
can PostgreSQL alone search Chinese lyrics at the scale in the non-functional requirements, without an extension that a minimal PostgreSQL image does not have?

The spike is not product code. It stays on the `spike/chinese-search` branch and the `spike-chinese-search` tag.

## Approaches

| Approach | Database locale | Index | Query |
| --- | --- | --- | --- |
| A | libc `C` | `pg_trgm` GIN | `lyrics ilike '%q%'` |
| B | builtin `C.UTF-8` | `pg_trgm` GIN | `lyrics ilike '%q%'` |
| C | builtin `C.UTF-8` | GIN on `search_tokens(lyrics)`: CJK unigrams, CJK bigrams and lowercase Latin words | `search_tokens(lyrics) @@ search_query(q)`, then an exact `strpos` recheck |

`schema.sql` defines the tables and the two functions of approach C. `seed.sql` makes 5,000 works and 20,000 versions with about 240 characters of lyrics each, from 150 common words of Chinese worship songs. Common words make short queries match most rows, which is the slow case.

## Run

Requirements: PostgreSQL 18 or 19 server binaries with `pg_trgm`, and Bash. The spike used PostgreSQL 18.7 and 19.0. For 19.0, replace `18.7.0` with `19.0.0` in the commands:

```sh
curl -LO https://github.com/theseus-rs/postgresql-binaries/releases/download/18.7.0/postgresql-18.7.0-x86_64-unknown-linux-gnu.tar.gz
tar xzf postgresql-18.7.0-x86_64-unknown-linux-gnu.tar.gz
PG_BIN=$PWD/postgresql-18.7.0-x86_64-unknown-linux-gnu/bin spikes/chinese-search/run.sh
```

The script makes a temporary cluster in `spikes/chinese-search/.run`, listens on `127.0.0.1:55432` (change it with `PORT`), and stops the cluster when it ends. A run takes about 4 minutes. `RUNS` sets the number of timed runs for each query (default 50).

## Result

Observed on 2026-12-03 on a shared Linux host with 6 vCPUs, with other services running. Latencies are for the whole SQL statement measured by `pgbench`, one client.

```text
## Trigrams that pg_trgm extracts from 奇異恩典
search_c: {}
search_builtin: {}

## Data size
works 5000
versions 20000
lyrics characters 4875671
trigram index 48 kB
token index 18 MB

## Lyrics search: top 20 works by matching versions, 50 runs each
approach | query | matching versions | plan | p50 ms | p95 ms
A | 主 | 17051 | Seq Scan | 68.4 | 86.4
B | 主 | 17051 | Seq Scan | 88.3 | 129.1
C | 主 | 17051 | Bitmap Index Scan | 58.1 | 90.2
A | 恩典 | 12284 | Bitmap Index Scan | 94.1 | 120.4
B | 恩典 | 12284 | Bitmap Index Scan | 121.1 | 195.3
C | 恩典 | 12284 | Bitmap Index Scan | 62.4 | 82.1
A | 十字架 | 12157 | Seq Scan | 91.1 | 164.9
B | 十字架 | 12157 | Seq Scan | 119.1 | 239.5
C | 十字架 | 12157 | Bitmap Index Scan | 59.8 | 69.4
A | 耶和華 | 0 | Bitmap Index Scan | 85.8 | 112.2
B | 耶和華 | 0 | Bitmap Index Scan | 105.2 | 141.0
C | 耶和華 | 0 | Bitmap Index Scan | 0.8 | 2.0
A | 奇異恩典 | 0 | Bitmap Index Scan | 100.4 | 164.0
B | 奇異恩典 | 0 | Bitmap Index Scan | 122.0 | 154.5
C | 奇異恩典 | 0 | Bitmap Index Scan | 1.4 | 5.5
A | hallelujah | 0 | Bitmap Index Scan | 1.3 | 5.7
B | hallelujah | 0 | Bitmap Index Scan | 1.2 | 5.9
C | hallelujah | 0 | Bitmap Index Scan | 0.5 | 2.2
```

## Findings

1. `pg_trgm` extracts no trigrams from Chinese text in PostgreSQL 18, with the libc `C` locale and with the builtin `C.UTF-8` locale. The trigram index holds only the Latin text (48 kB). A Chinese query reads every row and checks it, so approaches A and B cost 85 to 240 ms at p95 even when nothing matches.
2. Approach C uses its index for every query. A query that matches no row takes at most 5.5 ms at p95. A query that matches 60 to 85 percent of the 20,000 versions takes at most 90.2 ms at p95; counting and grouping the matches takes most of that time.
3. The exact `strpos` recheck makes approach C return the same rows as `ilike` for every query in the table.
4. Approach C needs no extension, so it works on a minimal PostgreSQL image and in the self-hosted Docker image.

## Result on PostgreSQL 19

Observed on 2026-12-06 with PostgreSQL 19.0 on the same host.

```text
## Trigrams that pg_trgm extracts from 奇異恩典
search_c: {}
search_builtin: {0x0dbd26,0x1d9061,0x368911,0x58ca4e,0x5f50b3}

## Data size
works 5000
versions 20000
lyrics characters 4875671
trigram index 24 MB
token index 18 MB

## Lyrics search: top 20 works by matching versions, 50 runs each
approach | query | matching versions | plan | p50 ms | p95 ms
A | 主 | 17051 | Seq Scan | 52.2 | 90.5
B | 主 | 17051 | Seq Scan | 80.6 | 112.0
C | 主 | 17051 | Bitmap Index Scan | 57.9 | 136.0
A | 恩典 | 12284 | Bitmap Index Scan | 74.6 | 107.3
B | 恩典 | 12284 | Seq Scan | 94.8 | 116.5
C | 恩典 | 12284 | Bitmap Index Scan | 55.5 | 72.7
A | 十字架 | 12157 | Seq Scan | 67.5 | 75.6
B | 十字架 | 12157 | Seq Scan | 94.3 | 111.4
C | 十字架 | 12157 | Bitmap Index Scan | 54.2 | 67.5
A | 耶和華 | 0 | Bitmap Index Scan | 70.4 | 90.0
B | 耶和華 | 0 | Bitmap Index Scan | 1.0 | 2.1
C | 耶和華 | 0 | Bitmap Index Scan | 0.7 | 1.7
A | 奇異恩典 | 0 | Bitmap Index Scan | 86.6 | 104.0
B | 奇異恩典 | 0 | Bitmap Index Scan | 1.8 | 4.8
C | 奇異恩典 | 0 | Bitmap Index Scan | 1.0 | 12.8
A | hallelujah | 0 | Bitmap Index Scan | 1.1 | 2.4
B | hallelujah | 0 | Bitmap Index Scan | 0.9 | 2.5
C | hallelujah | 0 | Bitmap Index Scan | 1.0 | 2.5
```

5. In PostgreSQL 19, `pg_trgm` extracts trigrams from Chinese text with the builtin `C.UTF-8` locale, but not with the libc `C` locale. Approach B then answers a query that matches no row in at most 4.8 ms at p95. It still reads every row for the three queries that match many rows.
6. Approach C uses its index for every query in PostgreSQL 19 too. Its worst p95 is 136.0 ms. selah supports PostgreSQL 18, where approach B does not work, so approach C stays the choice.

Approach C meets the search target of the non-functional requirements (p95 at most 300 ms for the search API) with margin on this data. The product query must limit the number of results and must not count every match of a one-character query.
