-- PIN poin member (4 angka, di-hash scrypt). Dipakai untuk menukar poin.
alter table members add column if not exists pin_hash text;
alter table members add column if not exists pin_failed int not null default 0;
alter table members add column if not exists pin_locked_until timestamptz;
