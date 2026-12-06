-- Fills one database with the scale from the non-functional requirements:
-- 5,000 works and 20,000 versions. Each version has about 120 words of lyrics.
-- The words are common words in Chinese worship songs, so short queries match many rows, as in real data.
select setseed(0.42) \gset

create temporary table words (w text);
insert into words
select unnest(string_to_array(
  '主 耶穌 神 愛 恩典 我們 祢 讚美 哈利路亞 榮耀 聖靈 十字架 救恩 平安 喜樂 盼望 信實 '
  '敬拜 歌頌 生命 道路 真理 光明 黑暗 天父 寶血 赦免 憐憫 慈愛 永遠 君王 國度 尊貴 '
  '大能 奇妙 聖潔 公義 應許 同在 安息 恩惠 信心 盼望 祝福 豐盛 醫治 釋放 自由 得勝 '
  '高舉 頌讚 稱頌 稱謝 感恩 心靈 誠實 仰望 等候 尋求 跟隨 順服 降服 奉獻 謙卑 破碎 '
  '更新 復興 火焰 江河 活水 磐石 山嶺 海洋 天空 星辰 晨星 羔羊 獅子 牧者 羊群 草場 '
  '曠野 錫安 耶路撒冷 以色列 教會 弟兄 姊妹 合一 相愛 擁抱 呼喊 跪下 舉手 歌唱 跳舞 '
  '每一天 每一刻 直到 永恆 世界 萬民 萬國 列邦 全地 遍地 天上 地下 心中 眼中 手中 '
  '我心 我靈 我的 祢的 主啊 神啊 何等 多麼 不再 不能 從未 唯有 只有 因為 所以 如此',
  ' '));

create temporary table titles (t text, sub text);
insert into titles values
  ('奇異恩典', 'Amazing Grace'),
  ('祢真偉大', 'How Great Thou Art'),
  ('耶和華祝福滿滿', null),
  ('祢信實何廣大', 'Great Is Thy Faithfulness'),
  ('平安夜', 'Silent Night'),
  ('主是我永遠的詩歌', null);

create function random_text(n int) returns text language sql volatile as $$
  with a as (select array_agg(w) as arr from words)
  select string_agg(a.arr[1 + floor(random() * cardinality(a.arr))::int], '')
  from a, generate_series(1, n)
$$;

insert into work (title, subtitle)
select coalesce(t.t, random_text(3)), t.sub
from generate_series(1, 5000) as g(i)
left join lateral (select * from titles offset g.i - 1 limit 1) as t on g.i <= 6;

insert into version (work_id, title, lyrics)
select w.id, w.title || ' ' || v.k, random_text(120)
from work as w
cross join generate_series(1, 4) as v(k);

drop function random_text(int);

analyze;
