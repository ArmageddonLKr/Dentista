// Project: dentista-av-agenda (Supabase). The anon key is safe to ship client-side —
// every table is protected by row-level security scoped to auth.uid().
window.SUPABASE_URL = 'https://reaxzmbmdsmdztmhnckk.supabase.co';
window.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJlYXh6bWJtZHNtZHp0bWhuY2trIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQxNjk2ODYsImV4cCI6MjA5OTc0NTY4Nn0.PpkJYsLvPNT3V7Q3olvXwI8dS6zm41kzA6LoxRXzfvw';

// This app has exactly one user (Anderson) — there's no login screen, the app
// signs itself in with this fixed account so every device shares the same
// synced agenda. These credentials are visible to anyone who reads the app's
// source, which is an accepted trade-off since the data here is just
// appointment scheduling info (patient name/phone/procedure), not full
// medical records — see PR discussion for the reasoning.
window.AV_ACCOUNT_EMAIL = 'anderson.vale@avagenda.local';
window.AV_ACCOUNT_PASSWORD = 'UqDAgtd4MeHvcNfKsqyBSiKb7TSBjBNBqmFThaWN';
