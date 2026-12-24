import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Public home page for signed-out visitors. The markup lives in index.html (plain HTML that
 * search engines and AI assistants can read without JavaScript); this shows that same markup
 * and turns its /login and /register links into in-app navigation.
 */
let landingHtml = '';
export const setLandingHtml = (html: string) => { landingHtml = html; };

export default function Landing() {
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.remove('app-boot');
    const el = ref.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a');
      const href = a?.getAttribute('href');
      if (!href || !href.startsWith('/') || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      navigate(href);
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, [navigate]);

  if (!landingHtml) return null;
  return <div ref={ref} dangerouslySetInnerHTML={{ __html: landingHtml }} />;
}
