import pg from 'pg'
import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config()

const { Client } = pg

const DB_URL = process.env.DB_URL
const SUPABASE_URL = process.env.VITE_SUPABASE_URL
// Use service role key if available for upload permissions; fallback to anon key
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY

console.log('=== IMAGE MIGRATION CONFIG ===')
console.log('DB_URL:', DB_URL ? 'Configured' : 'Missing')
console.log('SUPABASE_URL:', SUPABASE_URL)
console.log('Using Key:', process.env.SUPABASE_SERVICE_ROLE_KEY ? 'Service Role Key' : 'Anon Key (fallback)')
console.log('==============================\n')

function dataUrlToBuffer(dataUrl) {
  const parts = dataUrl.split(';base64,')
  if (parts.length < 2) {
    throw new Error('Invalid Base64 data URL')
  }
  const mimeType = parts[0].split(':')[1]
  const buffer = Buffer.from(parts[1], 'base64')
  return { mimeType, buffer }
}

async function run() {
  if (!DB_URL || !SUPABASE_URL || !SUPABASE_KEY) {
    console.error('Error: Missing environment variables DB_URL, VITE_SUPABASE_URL, or VITE_SUPABASE_ANON_KEY')
    process.exit(1)
  }

  // Initialize Supabase client
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

  // Connect to Database
  console.log('Connecting to database...')
  const dbClient = new Client({ connectionString: DB_URL })
  dbClient.on('error', (err) => {
    // Gracefully catch asynchronous connection drops/timeouts (e.g., ETIMEDOUT) to prevent Node crashes
    console.warn('\n[Note] Database connection warning:', err.message)
  })
  await dbClient.connect()

  try {
    // Ensure RLS policies exist for the "products" storage bucket
    console.log('Setting up public RLS policies on storage.objects for "products" bucket...')
    
    // We run these inside try/catch blocks because they might already exist and throw "relation already exists" errors
    try {
      await dbClient.query(`
        CREATE POLICY "Public Select Products" ON storage.objects
          FOR SELECT TO public USING (bucket_id = 'products')
      `)
      console.log('  Created Public Select policy.')
    } catch (e) {
      console.log('  Public Select policy already exists or skipped.')
    }

    try {
      await dbClient.query(`
        CREATE POLICY "Public Insert Products" ON storage.objects
          FOR INSERT TO public WITH CHECK (bucket_id = 'products')
      `)
      console.log('  Created Public Insert policy.')
    } catch (e) {
      console.log('  Public Insert policy already exists or skipped.')
    }

    try {
      await dbClient.query(`
        CREATE POLICY "Public Update Products" ON storage.objects
          FOR UPDATE TO public USING (bucket_id = 'products') WITH CHECK (bucket_id = 'products')
      `)
      console.log('  Created Public Update policy.')
    } catch (e) {
      console.log('  Public Update policy already exists or skipped.')
    }

    try {
      await dbClient.query(`
        CREATE POLICY "Public Delete Products" ON storage.objects
          FOR DELETE TO public USING (bucket_id = 'products')
      `)
      console.log('  Created Public Delete policy.')
    } catch (e) {
      console.log('  Public Delete policy already exists or skipped.')
    }

    // Fetch products with base64 images
    console.log('Fetching products with Base64 images from database...')
    const queryResult = await dbClient.query(
      "SELECT id, name, image_url FROM products WHERE image_url LIKE 'data:image/%'"
    )
    
    const products = queryResult.rows
    console.log(`Found ${products.length} products with Base64 images to migrate.`)

    if (products.length === 0) {
      console.log('No images need migration. All clean!')
      return
    }

    let successCount = 0
    let failCount = 0

    for (const p of products) {
      console.log(`Migrating product #${p.id}: ${p.name}...`)
      try {
        const { mimeType, buffer } = dataUrlToBuffer(p.image_url)
        const fileExt = mimeType.split('/')[1] || 'jpg'
        const filename = `product_${p.id}.${fileExt}`

        // Upload to Supabase Storage
        const { data, error } = await supabase.storage
          .from('products')
          .upload(filename, buffer, {
            contentType: mimeType,
            upsert: true
          })

        if (error) {
          throw error
        }

        // Get public URL
        const { data: { publicUrl } } = supabase.storage
          .from('products')
          .getPublicUrl(filename)

        // Update database row
        await dbClient.query(
          'UPDATE products SET image_url = $1, updated_at = now() WHERE id = $2',
          [publicUrl, p.id]
        )

        console.log(`  Successfully uploaded and updated to: ${publicUrl}`)
        successCount++
      } catch (err) {
        console.error(`  Failed to migrate product #${p.id}:`, err.message)
        failCount++
      }
    }

    console.log('\n=== MIGRATION COMPLETE ===')
    console.log(`Successfully migrated: ${successCount}`)
    console.log(`Failed: ${failCount}`)
    console.log('==========================')

  } finally {
    await dbClient.end()
  }
}

run().catch(console.error)
