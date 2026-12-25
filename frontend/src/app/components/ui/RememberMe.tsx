/** "Keep me signed in" for the login and sign-up forms. */
export default function RememberMe({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2.5 text-sm cursor-pointer">
      <input type="checkbox" className="mt-0.5 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>Keep me signed in<span className="block text-xs text-muted">For 30 days. Turn off on a shared phone or computer.</span></span>
    </label>
  );
}
