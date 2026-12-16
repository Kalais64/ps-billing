-- Data contoh untuk demo/dev. Password staf diisi oleh script seed (lihat apps/web/src/server/seed.ts).
-- ID tetap supaya mode demo (DB terpisah per server Vercel) tetap cocok antar-server.
insert into stations (id, code, name, sort) values
  ('00000000-0000-4000-8000-000000000101', 'PS-01', 'PS5 Meja 1', 1),
  ('00000000-0000-4000-8000-000000000102', 'PS-02', 'PS5 Meja 2', 2),
  ('00000000-0000-4000-8000-000000000103', 'PS-03', 'PS5 Meja 3', 3)
on conflict (code) do nothing;

insert into packages (id, name, minutes, price, sort) values
  ('00000000-0000-4000-8000-000000000201', '30 menit', 30, 8000, 1),
  ('00000000-0000-4000-8000-000000000202', '1 jam', 60, 15000, 2),
  ('00000000-0000-4000-8000-000000000203', '2 jam', 120, 28000, 3),
  ('00000000-0000-4000-8000-000000000204', '3 jam', 180, 40000, 4)
on conflict (id) do nothing;

insert into products (id, sku, name, category, price, cost, stock, min_stock) values
  ('00000000-0000-4000-8000-000000000301', 'SNK-001', 'Keripik kentang', 'snack', 10000, 6500, 24, 6),
  ('00000000-0000-4000-8000-000000000302', 'MNM-001', 'Teh botol', 'minuman', 6000, 3500, 36, 12),
  ('00000000-0000-4000-8000-000000000303', 'AKS-001', 'Stik DualSense (sewa tambahan / jam)', 'aksesoris', 5000, 0, 4, 2),
  ('00000000-0000-4000-8000-000000000304', 'AKS-002', 'Kabel USB-C', 'aksesoris', 35000, 22000, 3, 2)
on conflict (sku) do nothing;

insert into suppliers (id, name, phone) values ('00000000-0000-4000-8000-000000000401', 'Toko Grosir Cikarang', '6281200000000') on conflict (id) do nothing;

insert into settings (key, value) values
  ('loyalty', '{"earnRupiahPerPoint":1000,"pointValueRupiah":100,"maxRedeemRatio":0.5}'),
  ('cafe', '{"name":"Cafe PS Corner","ownerEmail":"owner@example.com"}')
on conflict (key) do nothing;
