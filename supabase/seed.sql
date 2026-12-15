-- Data contoh untuk demo/dev. Password staf diisi oleh script seed (lihat apps/web/src/server/seed.ts).
insert into stations (code, name, sort) values
  ('PS-01', 'PS5 Meja 1', 1),
  ('PS-02', 'PS5 Meja 2', 2),
  ('PS-03', 'PS5 Meja 3', 3)
on conflict (code) do nothing;

insert into packages (name, minutes, price, sort) values
  ('30 menit', 30, 8000, 1),
  ('1 jam', 60, 15000, 2),
  ('2 jam', 120, 28000, 3),
  ('3 jam', 180, 40000, 4);

insert into products (sku, name, category, price, cost, stock, min_stock) values
  ('SNK-001', 'Keripik kentang', 'snack', 10000, 6500, 24, 6),
  ('MNM-001', 'Teh botol', 'minuman', 6000, 3500, 36, 12),
  ('AKS-001', 'Stik DualSense (sewa tambahan / jam)', 'aksesoris', 5000, 0, 4, 2),
  ('AKS-002', 'Kabel USB-C', 'aksesoris', 35000, 22000, 3, 2)
on conflict (sku) do nothing;

insert into suppliers (name, phone) values ('Toko Grosir Cikarang', '6281200000000');

insert into settings (key, value) values
  ('loyalty', '{"earnRupiahPerPoint":1000,"pointValueRupiah":100,"maxRedeemRatio":0.5}'),
  ('cafe', '{"name":"Cafe PS Corner","ownerEmail":"owner@example.com"}')
on conflict (key) do nothing;
