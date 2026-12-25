import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Password field with a show/hide eye. Takes the same props as <input>, so it also works with react-hook-form. */
const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'>>(
  function PasswordInput({ placeholder = '••••••••', ...props }, ref) {
    const [show, setShow] = useState(false);
    return (
      <div className="relative">
        <input ref={ref} {...props} className="input !pr-11" type={show ? 'text' : 'password'} placeholder={placeholder}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button type="button" onClick={() => setShow((s) => !s)} onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-y-0 right-0 w-11 flex items-center justify-center rounded-r-lg text-muted hover:text-ink"
          aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    );
  },
);

export default PasswordInput;
