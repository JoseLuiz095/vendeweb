import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('3D checkout options follow the store palette independently of material balance', async () => {
  const db = new PGlite();
  try {
    const schema = await readFile(new URL('../supabase/migrations/202608280400_foodservice_shared_database.sql', import.meta.url), 'utf8');
    const inventory = await readFile(new URL('../supabase/migrations/202610091500_foodweb_inventory_foundation.sql', import.meta.url), 'utf8');
    await db.exec(`
      create role anon;
      create role authenticated;
      create table food_stores (id uuid primary key);
      create table food_products (id uuid primary key, store_id uuid not null references food_stores, unique(id, store_id));
      create table food_business_profiles (store_id uuid primary key, primary_segment text);
    `);
    await db.exec(schema.slice(schema.indexOf('create table if not exists public.food_option_groups'), schema.indexOf('create table if not exists public.food_delivery_zones')));
    await db.exec(inventory.slice(inventory.indexOf('create table if not exists public.food_inventory_items'), inventory.indexOf('create unique index')));
    const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
    const [store, other, full, limited, otherProduct, black, white, foreignColor, legacy, manual] =
      Array.from({ length: 10 }, (_, index) => id(index + 1));
    await db.exec(`
      insert into food_stores values ('${store}'), ('${other}');
      insert into food_business_profiles values ('${store}', 'printing3d'), ('${other}', 'retail');
      insert into food_products values ('${full}', '${store}'), ('${limited}', '${store}'),
        ('${otherProduct}', '${other}'), ('${legacy}', '${store}');
      insert into food_option_groups (id, store_id, name, kind, min_choices)
        values ('${manual}', '${store}', 'Cor', 'choice', 1);
      insert into food_product_option_groups (store_id, product_id, option_group_id)
        values ('${store}', '${legacy}', '${manual}');
      insert into food_inventory_items (id, store_id, name, item_type, unit) values
        ('${black}', '${store}', 'PLA preto', 'other', 'g'),
        ('${white}', '${store}', 'PLA branco', 'other', 'g'),
        ('${foreignColor}', '${other}', 'Cor de outra loja', 'other', 'g');
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261215133000_food_printing_color_choices.sql', import.meta.url), 'utf8'));
    const available = async (product) => (await db.query(`
      select i.id, i.name from food_product_option_groups l
      join food_option_groups g on g.id = l.option_group_id and g.store_id = l.store_id
      join food_option_items i on i.group_id = g.id and i.store_id = g.store_id
      where l.product_id = $1 and g.active and i.active order by i.name
    `, [product])).rows;
    const original = await available(full);
    assert.deepEqual(original.map(({ name }) => name), ['PLA branco', 'PLA preto']);
    assert.deepEqual(await available(otherProduct), []);
    assert.equal((await db.query('select printing_color_item_ids from food_products where id = $1', [legacy])).rows[0].printing_color_item_ids, null);

    await db.query('update food_products set printing_color_item_ids = $1 where id = $2', [[black, foreignColor], limited]);
    assert.deepEqual((await available(limited)).map(({ name }) => name), ['PLA preto']);
    await db.query('update food_inventory_items set printing_color_offered = false where id = $1', [black]);
    assert.deepEqual(await available(limited), []);
    assert.deepEqual(await available(full), [original[0]]);
    await db.query('update food_inventory_items set printing_color_offered = true where id = $1', [black]);
    assert.deepEqual(await available(full), original);
    assert.equal(Number((await db.query('select current_quantity from food_inventory_items where id = $1', [black])).rows[0].current_quantity), 0);

    await db.query(`
      insert into food_inventory_items (id, store_id, name, printing_color_name)
      values ($1, $2, 'PETG azul', 'Azul')
    `, [id(11), store]);
    assert.deepEqual((await available(full)).map(({ name }) => name), ['Azul', 'PLA branco', 'PLA preto']);
    assert.deepEqual((await available(limited)).map(({ name }) => name), ['PLA preto']);
  } finally {
    await db.close();
  }
});