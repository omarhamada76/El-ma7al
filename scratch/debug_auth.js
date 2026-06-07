import pg from 'pg'
import jwt from 'jsonwebtoken'
import dotenv from 'dotenv'

dotenv.config()

const { Client } = pg

const DB_URL = process.env.DB_URL
const JWT_SECRET = process.env.JWT_SECRET
const VITE_SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY
const VITE_API_ORIGIN = process.env.VITE_API_ORIGIN

console.log('=== CONFIGURATION ===')
console.log('DB_URL:', DB_URL ? 'Configured' : 'Missing')
console.log('JWT_SECRET:', JWT_SECRET ? 'Configured' : 'Missing')
console.log('VITE_SUPABASE_ANON_KEY:', VITE_SUPABASE_ANON_KEY ? 'Configured' : 'Missing')
console.log('VITE_API_ORIGIN:', VITE_API_ORIGIN)
console.log('=====================\n')

async function run() {
  if (!DB_URL || !JWT_SECRET || !VITE_SUPABASE_ANON_KEY || !VITE_API_ORIGIN) {
    console.error('Error: Missing required environment variables in .env')
    process.exit(1)
  }

  // 1. Connect to Database and fetch users
  console.log('Connecting to database...')
  const client = new Client({ connectionString: DB_URL })
  await client.connect()
  
  console.log('Fetching users from public.users table...')
  const res = await client.query('SELECT id, email, display_name, role, is_active FROM users')
  console.log('Users found in database:')
  console.table(res.rows)

  if (res.rows.length === 0) {
    console.error('No users found in database!')
    await client.end()
    return
  }

  const testUser = res.rows[0]
  console.log(`Using user [id: ${testUser.id}, email: ${testUser.email}] for JWT signing test.`)

  // 2. Sign JWT token
  const token = jwt.sign(
    {
      sub: String(testUser.id),
      email: testUser.email,
      role: testUser.role,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  )
  console.log('Signed JWT Token:', token.substring(0, 30) + '...')

  // 3. Request /auth/me from Edge Function
  const url = `${VITE_API_ORIGIN.replace(/\/$/, '')}/auth/me`
  console.log(`Sending GET request to: ${url}`)
  
  try {
    const apiRes = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'apikey': VITE_SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${token}`
      }
    })

    console.log('Response Status:', apiRes.status)
    const text = await apiRes.text()
    console.log('Response Body:', text)
  } catch (err) {
    console.error('API Request failed:', err.message)
  }

  await client.end()
}

run().catch(console.error)
