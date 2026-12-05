import { z } from 'zod'
import { FACULTIES } from '@/data/faculties'

export const emailSchema = z.string().trim().email('Enter a valid email address')
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password') })
export const newPasswordSchema = z.object({
  password: z.string().min(8, 'Use at least 8 characters'),
  confirm: z.string().min(1, 'Confirm your password'),
})
export const resetPasswordSchema = newPasswordSchema.refine(data => data.password === data.confirm, { message: 'Passwords do not match', path: ['confirm'] })
export const signUpSchema = newPasswordSchema.extend({
  name: z.string().trim().min(2, 'Enter your full name').max(100, 'Use 100 characters or fewer'),
  email: emailSchema,
}).refine(data => data.password === data.confirm, { message: 'Passwords do not match', path: ['confirm'] })

export const LEVELS = ['100', '200', '300', '400', '500'] as const
export const studentDetailsSchema = z.object({
  faculty: z.string().refine(value => FACULTIES.some(faculty => faculty.id === value), 'Select your faculty'),
  department: z.string().min(1, 'Select your department'),
  level: z.enum(LEVELS, { error: 'Select your current level' }),
}).refine(data => FACULTIES.find(faculty => faculty.id === data.faculty)?.departments.some(department => department.id === data.department), { message: 'Select a department in your faculty', path: ['department'] })
