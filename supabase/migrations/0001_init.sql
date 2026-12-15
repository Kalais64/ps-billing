-- =====================================================================
-- Sistem billing rental PS5 — skema inti
-- Target: Supabase Postgres (juga jalan di PGlite untuk dev & test).
-- Semua nominal = integer rupiah. Semua waktu = timestamptz (UTC).
-- Akses data hanya lewat server (service role / koneksi langsung).
-- RLS diaktifkan TANPA policy, jadi anon key Supabase tidak bisa baca/tulis apa pun.
-- =====================================================================

-- ---------- Staf & pengaturan ----------
create table staff (
  id            uuid primary key default gen_random_uuid(),
  username      text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  name          text not null,
  role          text not null check (role in ('owner','admin','cashier')),
  password_hash text not null,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------- Unit PS & TV ----------
create table stations (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[A-Z0-9-]{2,16}$'),
  name       text not null,
  active     boolean not null default true,
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

create table tv_devices (
  id               uuid primary key default gen_random_uuid(),
  station_id       uuid unique references stations(id) on delete set null,
  device_name      text not null default 'TV',
  token_hash       text not null unique,          -- sha256 dari token perangkat; token asli hanya dipegang TV
  pairing_code     text unique,                   -- 6 digit, dihapus setelah dipasangkan
  pairing_expires  timestamptz,
  paired_at        timestamptz,
  last_seen_at     timestamptz,
  app_version      text,
  revoked          boolean not null default false,
  created_at       timestamptz not null default now()
);

-- ---------- Paket & member ----------
create table packages (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  minutes    int not null check (minutes > 0 and minutes <= 24*60),
  price      int not null check (price >= 0),
  active     boolean not null default true,
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

create table members (
  id            uuid primary key default gen_random_uuid(),
  phone         text not null unique check (phone ~ '^628[0-9]{7,11}$'),
  name          text,
  points        int not null default 0 check (points >= 0),
  total_minutes int not null default 0,
  total_spent   int not null default 0,
  created_at    timestamptz not null default now()
);

-- ---------- Sesi main ----------
create table sessions (
  id           uuid primary key default gen_random_uuid(),
  station_id   uuid not null references stations(id),
  member_id    uuid references members(id),
  status       text not null default 'active' check (status in ('active','ended','stopped')),
  source       text not null check (source in ('customer','cashier')),
  started_at   timestamptz not null,
  ends_at      timestamptz not null,
  ended_at     timestamptz,
  stop_reason  text,
  created_at   timestamptz not null default now(),
  check (ends_at > started_at)
);
-- Kunci anti-dobel: satu unit hanya boleh punya satu sesi aktif.
create unique index sessions_one_active_per_station on sessions(station_id) where status = 'active';
create index sessions_started_at on sessions(started_at);

-- ---------- Order & pembayaran ----------
create table orders (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique,             -- kode acak yang dipakai di URL & ke payment gateway
  station_id     uuid not null references stations(id),
  session_id     uuid references sessions(id),
  member_id      uuid references members(id),
  package_id     uuid references packages(id),
  kind           text not null check (kind in ('start','extend')),
  minutes        int not null check (minutes > 0),
  subtotal       int not null check (subtotal >= 0),
  points_used    int not null default 0 check (points_used >= 0),
  discount       int not null default 0 check (discount >= 0),
  amount         int not null check (amount >= 0),
  points_earned  int not null default 0,
  method         text not null check (method in ('qris','cash')),
  provider       text not null,                    -- 'mock' | 'midtrans' | 'cash'
  provider_ref   text,
  qr_string      text,
  status         text not null default 'pending' check (status in ('pending','paid','expired','failed','cancelled')),
  needs_review   boolean not null default false,   -- dibayar tapi unit bentrok -> kasir cek/refund
  review_note    text,
  created_by     uuid references staff(id),        -- terisi kalau dibuat kasir (manual/cash)
  expires_at     timestamptz,
  paid_at        timestamptz,
  created_at     timestamptz not null default now(),
  check (amount = subtotal - discount)
);
create unique index orders_provider_ref on orders(provider, provider_ref) where provider_ref is not null;
create index orders_created_at on orders(created_at);
create index orders_station_status on orders(station_id, status);

-- Log mentah semua notifikasi dari payment gateway (diverifikasi atau tidak) untuk audit.
create table payment_events (
  id          bigint generated always as identity primary key,
  provider    text not null,
  order_code  text,
  event_type  text,
  verified    boolean not null,
  payload     jsonb not null,
  received_at timestamptz not null default now()
);

-- ---------- Pembelian & stok (snack, stik, kabel) ----------
create table products (
  id         uuid primary key default gen_random_uuid(),
  sku        text not null unique,
  name       text not null,
  category   text not null check (category in ('snack','minuman','aksesoris','lainnya')),
  unit       text not null default 'pcs',
  price      int not null default 0 check (price >= 0),
  cost       int not null default 0 check (cost >= 0),
  stock      int not null default 0 check (stock >= 0),
  min_stock  int not null default 0 check (min_stock >= 0),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text,
  created_at timestamptz not null default now()
);

create table purchase_orders (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  supplier_id uuid references suppliers(id),
  status      text not null default 'draft' check (status in ('draft','received','cancelled')),
  total       int not null default 0,
  note        text,
  created_by  uuid references staff(id),
  received_at timestamptz,
  created_at  timestamptz not null default now()
);

create table purchase_order_items (
  id         uuid primary key default gen_random_uuid(),
  po_id      uuid not null references purchase_orders(id) on delete cascade,
  product_id uuid not null references products(id),
  qty        int not null check (qty > 0),
  unit_cost  int not null check (unit_cost >= 0)
);

create table stock_movements (
  id         bigint generated always as identity primary key,
  product_id uuid not null references products(id),
  qty_delta  int not null check (qty_delta <> 0),
  reason     text not null check (reason in ('purchase','sale','adjustment')),
  unit_price int,                -- harga jual (sale) atau harga beli (purchase)
  ref        text,
  staff_id   uuid references staff(id),
  created_at timestamptz not null default now()
);
create index stock_movements_created_at on stock_movements(created_at);

-- ---------- Laporan & audit ----------
create table monthly_reports (
  period      text primary key check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  summary     jsonb not null,
  sent_to     text,
  sent_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- Email keluar (outbox). Provider email nyata (Resend) atau mode mock hanya menulis ke sini.
create table email_outbox (
  id          bigint generated always as identity primary key,
  to_address  text not null,
  subject     text not null,
  status      text not null check (status in ('sent','logged','failed')),
  provider    text not null,
  error       text,
  created_at  timestamptz not null default now()
);

-- Audit log: append-only. Semua aksi manual kasir, pembayaran, TV, dan PIN tercatat.
create table audit_log (
  id          bigint generated always as identity primary key,
  actor_type  text not null check (actor_type in ('system','staff','customer','tv','webhook')),
  actor_id    text,
  action      text not null,
  entity      text,
  entity_id   text,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_created_at on audit_log(created_at desc);

-- Audit log tidak boleh diubah atau dihapus.
create function audit_log_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'audit_log bersifat append-only';
end $$;
create trigger audit_log_no_update before update or delete on audit_log
  for each row execute function audit_log_immutable();

-- ---------- RLS: tolak semua akses lewat API publik Supabase ----------
alter table staff                enable row level security;
alter table settings             enable row level security;
alter table stations             enable row level security;
alter table tv_devices           enable row level security;
alter table packages             enable row level security;
alter table members              enable row level security;
alter table sessions             enable row level security;
alter table orders               enable row level security;
alter table payment_events       enable row level security;
alter table products             enable row level security;
alter table suppliers            enable row level security;
alter table purchase_orders      enable row level security;
alter table purchase_order_items enable row level security;
alter table stock_movements      enable row level security;
alter table monthly_reports      enable row level security;
alter table email_outbox         enable row level security;
alter table audit_log            enable row level security;
