# 給与ノート

毎月の給与明細を入力して、給与・手取り・控除・残業時間の推移をグラフで見るWebアプリです。データは Supabase（無料プラン）に保存されます。ログインすれば、スマホでもPCでも同じ明細が見られます。

- 画面：GitHub Pages（無料）
- データベース・ログイン：Supabase（無料プラン）
- ビルド不要：HTML・CSS・JavaScriptのファイルだけで動きます

## できること

- 給与明細の入力：企業名、支給、控除、残業時間。給与と賞与は分けて登録します
- 実質手取り・実質総支給：社宅の家賃のうち会社が払っている額を入れると、「実質手取り＝手取り＋社宅の会社負担額」「実質総支給＝総支給＋社宅の会社負担額」で集計し、グラフでは斜線で表示します。金額は前回分が自動で入ります（賞与には付きません）
- 企業名での絞り込み：企業が2社以上あると、グラフの上に企業の選択欄が出ます。転職した場合も会社ごとに推移を見られます
- 月別の積み上げグラフ：手取り・賞与・控除
- 期間スライサー：開始月と終了月のつまみをドラッグして表示期間を決めます（キーボードの矢印でも動きます）。「直近12か月・全期間・年度（4月〜翌年3月）」のボタンで一発で合わせることもできます。月別グラフと残業時間のグラフが連動します（年度別まとめは常に全期間）
- 残業時間の推移：月45時間の線と平均の線を表示し、残業1時間あたりの手当を計算します
- 年度別まとめ（4月〜翌年3月）：行を押すとその年度がグラフに表示されます
- CSVの書き出しと読み込み（Excelでそのまま開けます）
- メールアドレスとパスワードでログイン。行ごとのアクセス制御（RLS）により、本人のデータしか読み書きできません

## セットアップ（初回だけ・約10分）

### 1. Supabase のプロジェクトを作る

1. https://supabase.com にサインアップし、**New project** を押します。リージョンは `Northeast Asia (Tokyo)` がおすすめです
2. 左メニューの **SQL Editor** を開きます。[`supabase/schema.sql`](supabase/schema.sql) の中身をすべて貼り付けて **Run** します
   - 以前のバージョンで表を作った場合は、[`supabase/migrations/`](supabase/migrations/) の中のファイルを番号順に実行してください（`002_company.sql`：企業名、`003_housing_benefit.sql`：社宅の会社負担額）
3. **Authentication → URL Configuration** で、次の2つを設定します
   - Site URL：`https://toshiki18.github.io/salary-notebook/`
   - Redirect URLs：上と同じURLを追加します
4. 画面上部の **Connect** ボタンを押すと、次の2つが表示されます
   - Project URL（`https://xxxx.supabase.co`）。アドレスバーの `dashboard/project/` の次にある英字を `https://<英字>.supabase.co` の形にしても同じです
   - Publishable key（`sb_publishable_...`）。**Project Settings → API Keys** にもあります。古い `anon` キーは2026年末に廃止予定です

> `secret` / `service_role` キーは絶対に使わないでください。Publishable キーは公開しても安全なキーです。

### 2. `config.js` に接続先を書く

```js
window.SALARY_CONFIG = {
  supabaseUrl: "https://xxxx.supabase.co",
  supabaseKey: "sb_publishable_..."
};
```

GitHub上で `config.js` を開き、鉛筆アイコンから直接編集してコミットすれば完了です。

### 3. GitHub Pages を有効にする

リポジトリの **Settings → Pages** で、Branch に `main` と `/ (root)` を選んで **Save** します。1〜2分後に https://toshiki18.github.io/salary-notebook/ で開けます。

### 4. アカウントを作る

アプリを開いて、メールアドレスとパスワードで **新規登録** します。確認メールのリンクを開いてからログインしてください。

自分以外に登録させたくない場合は、自分の登録が終わったあと、Supabase の **Authentication → Sign In / Providers** で「Allow new users to sign up」をオフにします。

## iPhone のアプリとして使う

1. iPhone の **Safari** で https://toshiki18.github.io/salary-notebook/ を開きます
2. 画面下の共有ボタン（□に↑）→「**ホーム画面に追加**」→ 右上の「追加」
3. ホーム画面の「給与ノート」アイコンから開くと、Safari のバーなしの全画面で起動します

- ホーム画面のアプリは Safari とログイン状態が別なので、最初の1回だけアプリ内でログインしてください
- 開くたびに最新版を読み込みます。電波がないときも画面は開けますが、明細の読み込み・保存にはネット接続が必要です
- Android は Chrome のメニューから「ホーム画面に追加」（または「アプリをインストール」）

## データの保存先

| `config.js` | 保存先 |
|---|---|
| 設定済み | Supabase（ログインが必要） |
| 空のまま | このブラウザの localStorage |

ブラウザ内に保存していた明細がある状態でログインすると、「クラウドへ移す」ボタンが出ます。

## ファイル構成

```
index.html             画面
manifest.webmanifest   ホーム画面アプリの設定
sw.js                  オフラインでも画面を開くためのサービスワーカー
icons/                 アプリのアイコン
style.css              見た目
app.js                 動作（入力・グラフ・CSV・ログイン）
config.js              Supabase の接続先
lib/supabase-2.119.2.js  Supabase クライアント（固定版を同梱）
supabase/schema.sql    テーブル・RLS・集計ビュー
supabase/migrations/   既存の表を新しい形にする追加SQL
sample/sample.csv      CSV の例
```

## CSV の形式

1行目は見出しです：`年月,種別,企業名,残業時間,基本給,残業手当,各種手当,通勤手当,その他支給,健康保険,介護保険,厚生年金,雇用保険,所得税,住民税,その他控除,社宅の会社負担額,総支給,控除計,手取り,実質手取り,メモ`

- 年月は `2026-11` の形式です（`2026/11` でも読み込めます）
- 種別は「給与」か「賞与」です
- 総支給・控除計・手取り・実質手取りは読み込み時に再計算されます
