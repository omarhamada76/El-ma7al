import { api, getApiBase } from './client'
import type { User } from '@/types/api'

export interface LoginBody {
  email: string
  password: string
}

export interface LoginResponse {
  accessToken: string
  refreshToken?: string
  user: User
}

export async function getAuthStatus(): Promise<{ needsBootstrap: boolean; hasUsers: boolean }> {
  return api.get<{ needsBootstrap: boolean; hasUsers: boolean }>('/auth/status')
}

export async function bootstrapAdmin(body: {
  email: string
  password: string
  display_name?: string
}): Promise<LoginResponse> {
  return api.post<LoginResponse>('/auth/bootstrap', body)
}

export async function login(body: LoginBody): Promise<LoginResponse> {
  if (!body.email?.trim() || !body.password || body.password.length < 6) {
    throw new Error('البريد الإلكتروني وكلمة المرور (6 أحرف على الأقل) مطلوبان')
  }
  return api.post<LoginResponse>('/auth/login', body)
}

export async function logout(): Promise<void> {
  await api.post('/auth/logout', {}).catch(() => {})
}

export async function getMe(): Promise<User> {
  return api.get<User>('/auth/me')
}
