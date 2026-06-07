import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Client } = pg;
const connectionString = process.env.DB_URL || process.env.SUPABASE_DB_URL;

async function run() {
  const client = new Client({ connectionString });
  try {
    await client.connect();
    console.log('Connected to database.');

    const base64Res = await client.query("SELECT COUNT(*) FROM products WHERE image_url LIKE 'data:image/%'");
    console.log('Products with Base64 images:', base64Res.rows[0].count);

    const storageRes = await client.query("SELECT COUNT(*) FROM products WHERE image_url LIKE 'https://%amndgixbjuncnahuqwcw.supabase.co/storage/%'");
    console.log('Products with Storage URLs:', storageRes.rows[0].count);

    const otherRes = await client.query("SELECT COUNT(*) FROM products WHERE image_url IS NOT NULL AND image_url NOT LIKE 'data:image/%' AND image_url NOT LIKE 'https://%amndgixbjuncnahuqwcw.supabase.co/storage/%'");
    console.log('Products with other image URLs:', otherRes.rows[0].count);
    
    if (otherRes.rows[0].count > 0) {
      const sample = await client.query("SELECT id, name, image_url FROM products WHERE image_url IS NOT NULL AND image_url NOT LIKE 'data:image/%' AND image_url NOT LIKE 'https://%amndgixbjuncnahuqwcw.supabase.co/storage/%' LIMIT 5");
      console.log('Sample of other image URLs:');
      console.table(sample.rows);
    }
  } catch (err) {
    console.error('Error:', err);
  } finally {
    await client.end();
  }
}
run();
