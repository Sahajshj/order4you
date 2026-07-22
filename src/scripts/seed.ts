import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

// Parse .env.local file to get variables
function loadEnv() {
  try {
    const envPath = path.resolve(process.cwd(), '.env.local');
    if (!fs.existsSync(envPath)) {
      console.error('.env.local file not found at:', envPath);
      process.exit(1);
    }
    const envContent = fs.readFileSync(envPath, 'utf-8');
    const env: Record<string, string> = {};
    envContent.split('\n').forEach(line => {
      // Ignore comments and empty lines
      if (line.trim().startsWith('#') || !line.includes('=')) return;
      const parts = line.split('=');
      const key = parts[0].trim();
      let value = parts.slice(1).join('=').trim();
      // Strip outer quotes if any
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      env[key] = value;
    });
    return env;
  } catch (error) {
    console.error('Error parsing .env.local:', error);
    process.exit(1);
  }
}

const env = loadEnv();

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

// Create Supabase admin client using the service role key to bypass RLS
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});

async function main() {
  console.log('Starting Supabase Seeding Script...');

  // 1. Create or Find Auth Users
  const usersToCreate = [
    { email: 'burger_admin@order4you.com', password: 'password123', name: 'Burger Admin', role: 'admin' },
    { email: 'burger_kitchen@order4you.com', password: 'password123', name: 'Burger Kitchen', role: 'kitchen' },
    { email: 'pizza_admin@order4you.com', password: 'password123', name: 'Pizza Admin', role: 'admin' },
    { email: 'pizza_kitchen@order4you.com', password: 'password123', name: 'Pizza Kitchen', role: 'kitchen' }
  ];

  const authUserIds: Record<string, string> = {};

  for (const item of usersToCreate) {
    console.log(`Processing auth user: ${item.email}...`);
    // Check if user already exists in auth.users by retrieving it
    // Note: We can't query auth.users directly via standard select, but we can list users or try to create them.
    // Let's use the listUsers admin API.
    const { data: { users }, error: listError } = await supabase.auth.admin.listUsers();
    if (listError) {
      console.error('Error listing auth users:', listError);
      process.exit(1);
    }

    const existingUser = users.find(u => u.email === item.email);
    if (existingUser) {
      console.log(`User ${item.email} already exists with ID: ${existingUser.id}`);
      authUserIds[item.email] = existingUser.id;
    } else {
      // Create user
      const { data: { user }, error: createError } = await supabase.auth.admin.createUser({
        email: item.email,
        password: item.password,
        email_confirm: true,
        user_metadata: { full_name: item.name }
      });

      if (createError) {
        console.error(`Failed to create user ${item.email}:`, createError.message);
        process.exit(1);
      }

      if (user) {
        console.log(`Created user ${item.email} with ID: ${user.id}`);
        authUserIds[item.email] = user.id;
      }
    }
  }

  // Delay slightly to let the database trigger complete inserting the profiles
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Verify profiles exist
  for (const email of Object.keys(authUserIds)) {
    const userId = authUserIds[email];
    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .single();

    if (profileErr || !profile) {
      console.log(`Profile for ${email} (${userId}) not found. Inserting manually...`);
      const name = usersToCreate.find(u => u.email === email)?.name || '';
      const { error: insertErr } = await supabase
        .from('profiles')
        .insert({ id: userId, email, full_name: name });
      if (insertErr) {
        console.error(`Failed to insert profile for ${email}:`, insertErr.message);
      }
    }
  }

  // 2. Clear out existing tenant-related tables for safety (Repeatable Seeding)
  // Let's find existing tenants and clean them up
  const { data: existingTenants, error: getTenantsErr } = await supabase
    .from('tenants')
    .select('id, name')
    .in('name', ['Burger Joint', 'Bella Italia']);

  if (getTenantsErr) {
    console.error('Error fetching existing tenants:', getTenantsErr.message);
    process.exit(1);
  }

  if (existingTenants && existingTenants.length > 0) {
    const tenantIds = existingTenants.map(t => t.id);
    console.log(`Cleaning up old data for tenants: ${existingTenants.map(t => t.name).join(', ')}...`);
    // Delete memberships first
    await supabase.from('tenant_memberships').delete().in('tenant_id', tenantIds);
    // Delete tables
    await supabase.from('tables').delete().in('tenant_id', tenantIds);
    // Delete menu categories (cascades to items)
    await supabase.from('menu_categories').delete().in('tenant_id', tenantIds);
    // Delete orders (cascades to items)
    await supabase.from('orders').delete().in('tenant_id', tenantIds);
    // Delete service requests
    await supabase.from('service_requests').delete().in('tenant_id', tenantIds);
    // Delete tenants
    await supabase.from('tenants').delete().in('id', tenantIds);
  }

  // 3. Create Tenant: Burger Joint
  console.log('Seeding Burger Joint tenant...');
  const { data: burgerTenant, error: burgerTenantErr } = await supabase
    .from('tenants')
    .insert({
      name: 'Burger Joint',
      logo_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=128&h=128&fit=crop&auto=format',
      primary_color: '#e11d48', // rose-600
      currency: 'USD',
      tax_percent: 8.5
    })
    .select()
    .single();

  if (burgerTenantErr || !burgerTenant) {
    console.error('Failed to create Burger Joint tenant:', burgerTenantErr?.message);
    process.exit(1);
  }
  console.log(`Created Burger Joint tenant with ID: ${burgerTenant.id}`);

  // Create Tenant Memberships for Burger Joint
  const { error: burgerMemberErr1 } = await supabase
    .from('tenant_memberships')
    .insert({ user_id: authUserIds['burger_admin@order4you.com'], tenant_id: burgerTenant.id, role: 'admin' });
  const { error: burgerMemberErr2 } = await supabase
    .from('tenant_memberships')
    .insert({ user_id: authUserIds['burger_kitchen@order4you.com'], tenant_id: burgerTenant.id, role: 'kitchen' });

  if (burgerMemberErr1 || burgerMemberErr2) {
    console.error('Failed to create memberships for Burger Joint:', burgerMemberErr1?.message || burgerMemberErr2?.message);
    process.exit(1);
  }

  // Create Tables for Burger Joint
  const { data: burgerTables, error: burgerTablesErr } = await supabase
    .from('tables')
    .insert([
      { name: 'Table 1', tenant_id: burgerTenant.id },
      { name: 'Table 2', tenant_id: burgerTenant.id }
    ])
    .select();

  if (burgerTablesErr || !burgerTables) {
    console.error('Failed to create tables for Burger Joint:', burgerTablesErr?.message);
    process.exit(1);
  }
  console.log(`Created ${burgerTables.length} tables for Burger Joint`);

  // Create Menu Categories for Burger Joint
  const { data: burgerCats, error: burgerCatsErr } = await supabase
    .from('menu_categories')
    .insert([
      { name: 'Burgers', sort_order: 1, tenant_id: burgerTenant.id },
      { name: 'Sides', sort_order: 2, tenant_id: burgerTenant.id },
      { name: 'Drinks', sort_order: 3, tenant_id: burgerTenant.id }
    ])
    .select();

  if (burgerCatsErr || !burgerCats) {
    console.error('Failed to create categories for Burger Joint:', burgerCatsErr?.message);
    process.exit(1);
  }

  const burgerCatMap = new Map(burgerCats.map(c => [c.name, c.id]));

  // Create Menu Items for Burger Joint
  const burgerItems = [
    {
      tenant_id: burgerTenant.id,
      category_id: burgerCatMap.get('Burgers')!,
      name: 'Classic Cheeseburger',
      description: 'Juicy beef patty, cheddar, lettuce, tomato, house sauce',
      price_cents: 1200,
      image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: burgerTenant.id,
      category_id: burgerCatMap.get('Burgers')!,
      name: 'Crispy Chicken Burger',
      description: 'Crispy chicken breast, slaw, pickles, spicy mayo',
      price_cents: 1350,
      image_url: 'https://images.unsplash.com/photo-1625813506062-0aeb1d7a094b?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: burgerTenant.id,
      category_id: burgerCatMap.get('Sides')!,
      name: 'French Fries',
      description: 'Golden, crispy, salted fries',
      price_cents: 400,
      image_url: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: burgerTenant.id,
      category_id: burgerCatMap.get('Sides')!,
      name: 'Onion Rings',
      description: 'Crispy beer-battered onion rings',
      price_cents: 500,
      image_url: 'https://images.unsplash.com/photo-1639024471283-2bc7b3c6a267?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: burgerTenant.id,
      category_id: burgerCatMap.get('Drinks')!,
      name: 'Craft Beer',
      description: 'Local IPA, served cold',
      price_cents: 650,
      image_url: 'https://images.unsplash.com/photo-1608270176050-12ec057de8fd?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: burgerTenant.id,
      category_id: burgerCatMap.get('Drinks')!,
      name: 'Soft Drink',
      description: 'Coca-Cola, Sprite, or Fanta',
      price_cents: 250,
      image_url: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=300&h=200&fit=crop&auto=format',
      is_available: true
    }
  ];

  const { error: burgerItemsErr } = await supabase.from('menu_items').insert(burgerItems);
  if (burgerItemsErr) {
    console.error('Failed to create menu items for Burger Joint:', burgerItemsErr.message);
    process.exit(1);
  }
  console.log('Seeded menu items for Burger Joint');


  // 4. Create Tenant: Bella Italia
  console.log('Seeding Bella Italia tenant...');
  const { data: pizzaTenant, error: pizzaTenantErr } = await supabase
    .from('tenants')
    .insert({
      name: 'Bella Italia',
      logo_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=128&h=128&fit=crop&auto=format',
      primary_color: '#16a34a', // green-600
      currency: 'EUR',
      tax_percent: 10.0
    })
    .select()
    .single();

  if (pizzaTenantErr || !pizzaTenant) {
    console.error('Failed to create Bella Italia tenant:', pizzaTenantErr?.message);
    process.exit(1);
  }
  console.log(`Created Bella Italia tenant with ID: ${pizzaTenant.id}`);

  // Create Tenant Memberships for Bella Italia
  const { error: pizzaMemberErr1 } = await supabase
    .from('tenant_memberships')
    .insert({ user_id: authUserIds['pizza_admin@order4you.com'], tenant_id: pizzaTenant.id, role: 'admin' });
  const { error: pizzaMemberErr2 } = await supabase
    .from('tenant_memberships')
    .insert({ user_id: authUserIds['pizza_kitchen@order4you.com'], tenant_id: pizzaTenant.id, role: 'kitchen' });

  if (pizzaMemberErr1 || pizzaMemberErr2) {
    console.error('Failed to create memberships for Bella Italia:', pizzaMemberErr1?.message || pizzaMemberErr2?.message);
    process.exit(1);
  }

  // Create Tables for Bella Italia
  const { data: pizzaTables, error: pizzaTablesErr } = await supabase
    .from('tables')
    .insert([
      { name: 'Table 10', tenant_id: pizzaTenant.id },
      { name: 'Table 11', tenant_id: pizzaTenant.id }
    ])
    .select();

  if (pizzaTablesErr || !pizzaTables) {
    console.error('Failed to create tables for Bella Italia:', pizzaTablesErr?.message);
    process.exit(1);
  }
  console.log(`Created ${pizzaTables.length} tables for Bella Italia`);

  // Create Menu Categories for Bella Italia
  const { data: pizzaCats, error: pizzaCatsErr } = await supabase
    .from('menu_categories')
    .insert([
      { name: 'Pizzas', sort_order: 1, tenant_id: pizzaTenant.id },
      { name: 'Pastas', sort_order: 2, tenant_id: pizzaTenant.id },
      { name: 'Desserts', sort_order: 3, tenant_id: pizzaTenant.id }
    ])
    .select();

  if (pizzaCatsErr || !pizzaCats) {
    console.error('Failed to create categories for Bella Italia:', pizzaCatsErr?.message);
    process.exit(1);
  }

  const pizzaCatMap = new Map(pizzaCats.map(c => [c.name, c.id]));

  // Create Menu Items for Bella Italia
  const pizzaItems = [
    {
      tenant_id: pizzaTenant.id,
      category_id: pizzaCatMap.get('Pizzas')!,
      name: 'Margherita Pizza',
      description: 'San Marzano tomatoes, fresh mozzarella, basil, olive oil',
      price_cents: 1100,
      image_url: 'https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: pizzaTenant.id,
      category_id: pizzaCatMap.get('Pizzas')!,
      name: 'Diavola Pizza',
      description: 'Spicy salami, mozzarella, tomatoes, chili flakes',
      price_cents: 1400,
      image_url: 'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: pizzaTenant.id,
      category_id: pizzaCatMap.get('Pastas')!,
      name: 'Carbonara Pasta',
      description: 'Spaghetti, guanciale, egg yolk, pecorino romano, black pepper',
      price_cents: 1500,
      image_url: 'https://images.unsplash.com/photo-1612874742237-6526221588e3?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: pizzaTenant.id,
      category_id: pizzaCatMap.get('Desserts')!,
      name: 'Tiramisu',
      description: 'Classic Italian tiramisu with espresso and mascarpone',
      price_cents: 650,
      image_url: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=300&h=200&fit=crop&auto=format',
      is_available: true
    },
    {
      tenant_id: pizzaTenant.id,
      category_id: pizzaCatMap.get('Desserts')!,
      name: 'Red Wine',
      description: 'Glass of Chianti Classico',
      price_cents: 700,
      image_url: 'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=300&h=200&fit=crop&auto=format',
      is_available: true
    }
  ];

  const { error: pizzaItemsErr } = await supabase.from('menu_items').insert(pizzaItems);
  if (pizzaItemsErr) {
    console.error('Failed to create menu items for Bella Italia:', pizzaItemsErr.message);
    process.exit(1);
  }
  console.log('Seeded menu items for Bella Italia');

  console.log('\n--- Seed Complete ---');
  console.log('Auth Credentials Created:');
  console.log('- Burger Joint Admin:   burger_admin@order4you.com / password123');
  console.log('- Burger Joint Kitchen: burger_kitchen@order4you.com / password123');
  console.log('- Bella Italia Admin:   pizza_admin@order4you.com / password123');
  console.log('- Bella Italia Kitchen: pizza_kitchen@order4you.com / password123');
  
  console.log('\nTable QR Tokens generated:');
  console.log('Burger Joint:');
  for (const tbl of burgerTables) {
    console.log(`- ${tbl.name}: http://localhost:3000/order/${tbl.qr_token}`);
  }
  console.log('Bella Italia:');
  for (const tbl of pizzaTables) {
    console.log(`- ${tbl.name}: http://localhost:3000/order/${tbl.qr_token}`);
  }
}

main().catch(err => {
  console.error('Seeding process encountered an error:', err);
});
