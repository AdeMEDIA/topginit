import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
interface InputProps extends InputHTMLAttributes<HTMLInputElement> { label?: string; error?: string; leftIcon?: ReactNode; rightIcon?: ReactNode }
export const Input = forwardRef<HTMLInputElement, InputProps>(({ className, label, error, leftIcon, rightIcon, id, ...props }, ref) => {
  const generated = useId()
  const inputId = id ?? generated
  return <div className="flex flex-col gap-1.5">{label && <label htmlFor={inputId} className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</label>}<div className="relative">{leftIcon && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">{leftIcon}</span>}<input {...props} id={inputId} ref={ref} aria-invalid={!!error} aria-describedby={error ? inputId + '-error' : props['aria-describedby']} className={cn('w-full rounded-lg border bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none transition-colors border-slate-200 dark:border-slate-700 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20', error && 'border-danger-500', leftIcon && 'pl-10', rightIcon && 'pr-10', className)} />{rightIcon && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">{rightIcon}</span>}</div>{error && <p id={inputId + '-error'} className="text-xs text-danger-600" role="alert">{error}</p>}</div>
})
Input.displayName = 'Input'
