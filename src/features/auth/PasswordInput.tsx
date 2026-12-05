import { forwardRef, useState, type ComponentPropsWithoutRef } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/Input'

export const PasswordInput = forwardRef<HTMLInputElement, Omit<ComponentPropsWithoutRef<typeof Input>, 'type' | 'rightIcon'>>(
  ({ label = 'Password', ...props }, ref) => {
    const [visible, setVisible] = useState(false)
    return <Input {...props} ref={ref} label={label} type={visible ? 'text' : 'password'} data-password-field
      rightIcon={<button className="account-password-toggle" type="button" aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()} aria-pressed={visible} onClick={() => setVisible(value => !value)}>
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>} />
  },
)
PasswordInput.displayName = 'PasswordInput'
