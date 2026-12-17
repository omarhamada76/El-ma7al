import { createClient } from '@supabase/supabase-js'
import { uploadWithInlineFallback } from './productImage'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)
export const useLocalBackend = (): boolean => true

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

/** Convert Base64 data URL to Blob */
export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(';base64,')
  if (parts.length < 2) {
    throw new Error('Invalid Base64 data URL')
  }
  const contentType = parts[0].split(':')[1]
  const raw = window.atob(parts[1])
  const rawLength = raw.length
  const uInt8Array = new Uint8Array(rawLength)

  for (let i = 0; i < rawLength; ++i) {
    uInt8Array[i] = raw.charCodeAt(i)
  }

  return new Blob([uInt8Array], { type: contentType })
}

/** Upload product image to Supabase Storage bucket 'products' */
export async function uploadProductImage(base64DataUrl: string): Promise<string> {
  return uploadWithInlineFallback(base64DataUrl, uploadToProductStorage)
}

async function uploadToProductStorage(base64DataUrl: string): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase client is not configured')
  }

  const blob = dataUrlToBlob(base64DataUrl)
  const filename = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.jpg`

  const { error } = await supabase.storage
    .from('products')
    .upload(filename, blob, {
      cacheControl: '3600',
      upsert: false,
      contentType: 'image/jpeg',
    })

  if (error) {
    throw error
  }

  const { data: { publicUrl } } = supabase.storage
    .from('products')
    .getPublicUrl(filename)

  return publicUrl
}
