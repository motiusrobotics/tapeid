alter table package_quotes
  alter column name_price_usd type numeric(20, 9),
  alter column circuits_price_usd type numeric(20, 9),
  alter column total_usd type numeric(20, 9);
