import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Password field with a show/hide toggle. */
export default function PasswordInput({ value, onChange, autoComplete, autoFocus, placeholder = '••••••••' }: {
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className="input pr-10" type={show ? 'text' : 'password'} value={value} placeholder={placeholder}
        autoComplete={autoComplete} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} required />
      <button type="button" onClick={() => setShow((s) => !s)} tabIndex={-1}
        className="absolute inset-y-0 right-0 px-3 text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}
