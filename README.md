# 麺部マップ

公開ページ: https://menbu-map.github.io/ （SHOPを直接開く: https://menbu-map.github.io/#shop ）

## 画面

- 地図が全画面。上に検索欄（場所と麺を一緒に入れられる。全国対応）と絞り込みボタン、右下に現在地ボタン。
- 開くと最初に「ホーム」（`home.js`・`home.css`）が地図の上に出る。巡礼した人の多い店が大きなカードで流れ、「地図」を押すと今までの地図になる。共有リンク（`#s=`）とSHOPのリンク（`#shop`）から開いたとき、記録がまだ無いとき、受け口が止まっているときは、今までどおり地図が出る。
- ホームのカードか、地図の店のカードの「写真と口コミを大きく見る」を押すと、店の詳細が下から出る。投稿の写真とひとことが横に流れ、「お店・口コミ・写真」を切り替えられる。Googleの評価・価格帯・営業時間・口コミ3件・写真1枚も出る（地図がGoogleの日だけ。地図の店のカードと同じ1日30回の中で、1店1回だけ読む）。
- 店の一覧は下から引き出すシート（PCでは左側）。ピンや一覧の店を押すと、店のカード（評価・写真・口コミ・経路）が出る。
- 下のタブ（ホーム・地図・巡礼・予定・麺AI）は全画面で共通。SHOP（Tシャツ予約）・ポイント・説明は上のバーから開く。
- 各画面の見た目は `ui.css`（ホームと同じ丸いボタンと朱の見出し）。SHOP・初開拓・ポイント・このマップについて・日程調整は `.panel.full`。

## 構成

| 部品 | 場所 | 役割 |
|---|---|---|
| 地図ページ | このリポジトリの `index.html`（GitHub Pages） | 地図・検索・麺AI・SHOPの画面 |
| 受け口 | Supabase Edge Function `menbu-ask`（控え: `ops/menbu-ask.index.ts`） | 麺AI／店一覧／近くの麺の店／Tシャツ予約 |
| 写真の受け口 | Supabase Edge Function `menbu-photo`（控え: `ops/menbu-photo.index.ts`） | 写真投稿。ページで長辺1280pxに縮めたJPEG（上限600KB）を公開バケット `menbu-photos` に預かり、表 `menbu_photos` に記録して2ポイント（その店の最初の1枚は＋2ポイントのボーナス。「行った」は1ポイント）。同じ相手は1日10件まで。GET `?keys=1` は写真が投稿された店の目印の一覧（ページが「未開拓」を外すのに使う） |
| プロフィールの受け口 | Supabase Edge Function `menbu-profile`（控え: `ops/menbu-profile.index.ts`）と、表 `menbu_profiles`（作り方: `ops/sql/20261224_menbu_profiles.sql`） | ランキングの名前から開くプロフィール（`profile.js`・`profile.css`）。GET `?name=…` は行った店の数・投稿した写真・本人の写真と答え（行った店の名前と日付は返さない）、`?faces=1` はランキングの小さな写真。保存と削除は、LINEのIDトークンをLINEに確かめて持ち主と分かった人だけ（1日20回）。写真は720×900のJPEG・300KBまで、撮影場所などの情報は落とし、バケット `menbu-photos` の `profile/` に置く。差し替え・削除で古い写真も消す。「知らせる」1回でいったん隠れ、運営が `ops/sql/profile_admin.sql` で戻すか消す |
| 店データ | Supabase の表 `menbu_shops` | 行を足すとページとAIに反映される |
| 取り込み記録 | Supabase の表 `menbu_imports` | 取り込み済みのLINE書き出しの記録 |
| AI利用回数 | 表 `menbu_ai_usage`・`menbu_ai_ip`（関数 `menbu_ai_hit`） | 全体1日600回、同じ相手は1日80回まで。接続元は伏せ字で記録し8日で消える |
| Googleマップの回数 | 表 `menbu_gmaps_usage`（関数 `menbu_gmaps_hit`） | 地図の読み込みは1日300回まで。超えた日は国土地理院の地図で動く |
| Googleの店検索の回数 | 表 `menbu_gplaces_usage`（関数 `menbu_gplaces_hit`） | 近くの麺の店のGoogle検索（Nearby Search Pro）は1日150回まで。超えた日はホットペッパーと地図データだけで出す |
| 利用人数 | 表 `menbu_devices`（関数 `menbu_device_hit`。作り方: `ops/sql/20261222_menbu_devices.sql`） | 週に何人が使っているか。ページが開いた日に1日1回送る無作為の番号を、受け口で伏せ字にして1日1件だけ残す。名前・場所・接続元とは結びつけず、56日で消える。毎週の数字は `ops/sql/weekly_report.sql` |
| Tシャツ予約 | 表 `menbu_tshirt_config`（設定1行）・`menbu_tshirt_orders`（予約） | 受付の開閉・価格・締切・サイズ・色と、予約の記録 |
| 旧URL | `startright3/menbu-map` | 新URLへの転送だけ |

受け口の使い分け（GETは `?…`、POSTは本文）:

- `?shops=1` 店一覧（とGoogleマップ用のブラウザ鍵）
- `?near=1&lat=…&lon=…&r=…&kw=…` 近くの麺の店（ホットペッパー。AIは使わない）
- `?gplaces=1` Googleで近くの店を探してよいか（1日150回の札。検索そのものはページからGoogleに直接聞く）
- `?top=1` 巡礼の多い店（店ごとの人数。「行った」の人と写真を投稿した人を合わせ、同じ人は1人。名前は返さない。1分おき）
- `?tshirt=1` Tシャツの受付状況
- POST `{q:…}` 麺AI／POST `{action:"tshirt",…}` Tシャツ予約（同じ相手から1日5件まで）

## 外部サービスと無料枠

- Googleマップ（プロジェクト「menbu-map」）: 鍵「menbu-map browser」は `https://menbu-map.github.io/*` とMaps JavaScript API・Places API (New) だけに制限。鍵は Supabase の `GOOGLE_MAPS_BROWSER_KEY` にだけ置く。Google側の1日上限（地図320回、近くの店の検索150回、店のカード用の検索30回、写真30回、ほかは0）で月の無料枠内に収めている。
- ホットペッパーグルメ Webサービス: 近くの麺の店と麺AIの候補。表示には「Powered by ホットペッパーグルメ Webサービス」を出す。
- OpenStreetMap（Overpass）: 近くの麺の店の補助。混んでいて取れないことがある。
- 麺AIの文章: OpenAI（gpt-4o-mini）。

## 更新のしかた

- 店を足す: `menbu_shops` に行を足す（ページの作り直しは不要）。LINEの書き出しを Googleドライブ「麺部LINE取り込み」に置くと、毎日の定期タスクが足す候補を山下さんに出し、返事をもらってから足す。
- Tシャツの受付を開ける: `menbu_tshirt_config` の `open=true` と `price`・`deadline`（日付）・`sizes`・`colors`・`handover` を入れる。締切日の翌日から自動で受付終了になり、SHOPから消える。テストの予約は `status='canceled'` にする。
- 巡礼リスト: `menbu_shops` の店に加えて、写真が投稿された麺部の店以外の店（表 `menbu_photos` の `shop_key` が `p:店名@緯度,経度`）も自動で巡礼の対象になる。数・一覧・「全店制覇」はその合計で数える。
- ホームのカードに写真を入れる: 人が見て、顔や名前が写っていないこと・使ってよいことを確かめた写真だけを使う。`ops/cards/cardphoto.js` で加工し（切り抜き・明るさ・背景のなじませだけ。具や盛りは変えない）、`cards/` に置いて `cards/cards.json` に `{"店の目印":{"img":"cards/〇〇.webp","g":"地の色","i":"文字の色"}}` を足す。加工した写真のない店はイメージの絵になり、だれも写真を投稿していない店には「写真求む」のはんこが付く（投稿されると消える。カードの写真が実物に変わるのは、上の手順で加工して足したあと）。外すときは行とファイルを消す。
- ホームの動きを確かめる: `JSDOM=<jsdomの場所> node tests/home.mjs`
- プロフィールの受け口と画面を確かめる: `JSDOM=<jsdomの場所> node tests/profile.mjs`（受け口は、作り物のデータベース・LINE・保管場所で動かす）
- 初開拓（`hatsu.js`・`hatsu.css`）: 目印が `p:` の店（LINEに上がっていない、もとは黒い印の店）に最初に写真を載せた人。表は増やさず、`menbu_photos` の番号のいちばん小さい写真で毎回決める。写真の行を消すと、次に古い写真の人に移る（いなければ黒い印に戻る）。ポイントは今までの「写真2＋最初の1枚2」のまま。お店の割引や特典ではないので、そう読める言葉を画面に使わない。はんこの絵は `ops/cards/hatsu-stamp.py`。
- 初開拓の受け口: Supabase Edge Function `menbu-hatsu`（控え: `ops/menbu-hatsu.index.ts`。読むだけ）が一覧を返し、`menbu-photo` の返事の `hatsu` が、いま載せた1枚が初開拓かどうかを返す。
- 初開拓を確かめる: `JSDOM=<jsdomの場所> node tests/hatsu.mjs`
- 使われ方の集計（Googleアナリティクス4）: `measure.js`。「使ってよい」を押した人だけ数える（LINEの決まりで、Cookieで利用者を数えるには同意が要るため）。送るのは画面の名前・ボタンの種類・入口だけで、名前・店・検索した言葉・場所・URLの後ろの部分は渡さない。先頭の `GA_ID` を空にすると、帯も集計も止まる。画面を足したら `SCREENS` に足す。GA4の側で「拡張計測機能」を入れない（本物のURLや外部リンクの行き先が送られるため）。確かめ方: `JSDOM=<jsdomの場所> node tests/measure.mjs`
- 画面を直す: `index.html` を直して main に push（1分ほどで反映）。
- 受け口を直す: `ops/menbu-ask.index.ts` を直して Supabase に配備し直す。配備したら控えも更新する。

## 守ること

- 投稿された写真は公開バケット `menbu-photos` に置かれ、URLを知っていれば誰でも見られる。投稿画面に「顔が写る写真は控えてください」と出している。不適切な写真は Supabase の Storage から消し、表 `menbu_photos` の行も消す。
- このリポジトリとページは公開。メンバーの名前・LINEの発言・鍵は置かない。Tシャツ予約の名前は Supabase の表にだけあり、ページには出さない。
- 鍵（AI・ホットペッパー・Google）は Supabase 側にだけあり、コードには書かない。
- 受け口は `https://menbu-map.github.io` からの利用だけ受け付ける。URLを変えるときは受け口の `ORIGIN_RE` と、Googleの鍵の制限も変える。

## 止まったときの確認順

1. https://menbu-map.github.io/ が開くか（GitHub Pages）
2. `https://uvdodybrxmllldazdtbu.supabase.co/functions/v1/menbu-ask` を開いて `{"ok":true,"llm":"...","hotpepper":true}` が返るか
3. 地図が白黒のGoogleでなく国土地理院になる: その日の300回に達したか、Googleの鍵の制限・請求設定
4. 口コミ・写真が出ない: Google側の1日上限（店の検索・写真30回）に達したか
5. 麺AIだけ答えない: 1日の上限（`menbu_ai_usage`・`menbu_ai_ip`）、AIの鍵の残高
6. 近くの店が少ない・出ない: ホットペッパーの応答、Overpassの混雑。時間をおく
