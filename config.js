// Supabase の接続先。Supabase の Project Settings → API (Data API / API Keys) に出ている値を入れてください。
// anon / publishable キーは公開しても安全なキーです（行ごとのアクセス制御 RLS で本人のデータしか読めません）。
// service_role / secret キーは絶対に入れないでください。
// 両方とも空のままだと、データはこのブラウザ内（localStorage）に保存されます。
window.SALARY_CONFIG = {
  supabaseUrl: "https://ieieccurfklgdumegqwn.supabase.co",
  supabaseKey: "sb_publishable_G4qJYYmAfWFnvXgEuhvdew_d-koM2Yx"
};
