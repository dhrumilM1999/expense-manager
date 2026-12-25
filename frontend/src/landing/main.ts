/**
 * Public home page behaviour (index.html). Plain TypeScript, no React: the page is static HTML
 * so search engines and AI assistants can read it, and this only adds motion and small helpers.
 */
import './fonts';
import './landing.css';
import { startMotion } from './motion';

const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(s));
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// (Signed-in visitors and home-screen launches are sent to /dashboard by the inline script in
// index.html, before anything is drawn. With ?home they stay; offer the dashboard then.)
// ---- Signed in on this tab? Offer the dashboard instead of "Log in". ----
if (sessionStorage.getItem('em_token') || localStorage.getItem('em_token')) {
  $$<HTMLAnchorElement>('[data-auth="login"]').forEach((a) => { a.href = '/dashboard'; a.textContent = 'Open dashboard'; });
  $$<HTMLAnchorElement>('[data-auth="signup"]').forEach((a) => { a.href = '/dashboard'; a.textContent = 'Open app'; });
}

// ---- "Install app": the browser's own install window where there is one, else the steps on the login page. ----
{
  let ready: (Event & { prompt(): Promise<void> }) | null = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ready = e as typeof ready; });
  window.addEventListener('appinstalled', () => $$('[data-install]').forEach((a) => a.remove()));
  $$('[data-install]').forEach((a) => a.addEventListener('click', (e) => {
    if (!ready) return; // follow the link
    e.preventDefault();
    void ready.prompt();
    ready = null; // works once
  }));
}

// ---- Header: mobile menu ----
{
  const btn = $<HTMLButtonElement>('#menu-btn');
  const menu = $('#menu');
  const set = (open: boolean) => { menu?.classList.toggle('open', open); btn?.setAttribute('aria-expanded', String(open)); };
  btn?.addEventListener('click', () => set(!menu?.classList.contains('open')));
  menu?.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
}

// ---- Phone status bars show the visitor's real time, not a made-up one. ----
{
  const tick = () => {
    const t = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?[ap]m$/i, '');
    $$('[data-clock]').forEach((el) => { el.textContent = t; });
  };
  tick(); setInterval(tick, 30_000);
}

// ---- Motion: GSAP hero, scroll reveals, line drawings, parallax, count-up (motion.ts) ----
startMotion();

// ---- Story: the sticky phone changes screen as each step scrolls past ----
{
  const steps = $$('.story-step');
  const shots = $$<HTMLImageElement>('.story-screens img');
  const callout = $('#story-callout');
  let current = -1;
  const show = (i: number) => {
    if (i === current) return; current = i;
    steps.forEach((s, k) => s.classList.toggle('on', k === i));
    shots.forEach((img, k) => img.classList.toggle('on', k === i));
    const src = steps[i]?.querySelector<HTMLTemplateElement>('template');
    if (callout && src) {
      callout.classList.add('swap');
      setTimeout(() => { callout.innerHTML = src.innerHTML; callout.classList.remove('swap'); }, 220);
    }
  };
  if (steps.length && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) show(steps.indexOf(e.target as HTMLElement)); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    steps.forEach((s) => io.observe(s));
  }
  if (steps.length) show(0);
}

// ---- Feature tabs: switch on click, move on by themselves while on screen ----
$$('[data-tabs]').forEach((root) => {
  const tabs = $$<HTMLButtonElement>('[role="tab"]', root);
  const panels = $$('[role="tabpanel"]', root);
  const bar = $('.lp-tabs', root);
  const ms = 7000;
  let i = 0; let timer = 0; let visible = false; let hovered = false;
  root.style.setProperty('--tab-ms', `${ms}ms`);
  const select = (n: number, focus = false) => {
    i = (n + tabs.length) % tabs.length;
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
    panels.forEach((p, k) => p.classList.toggle('on', k === i));
    if (focus) tabs[i].focus();
    schedule();
  };
  const schedule = () => {
    clearTimeout(timer);
    const running = visible && !hovered && !reduceMotion;
    bar?.classList.toggle('paused', !running);
    if (running) timer = window.setTimeout(() => select(i + 1), ms);
  };
  tabs.forEach((t, k) => {
    t.addEventListener('click', () => select(k));
    t.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); select(i + 1, true); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); select(i - 1, true); }
    });
  });
  root.addEventListener('pointerenter', () => { hovered = true; schedule(); });
  root.addEventListener('pointerleave', () => { hovered = false; schedule(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }, { threshold: 0.35 }).observe(root);
  select(0);
});

// ---- Demo video: big play button and chapters ----
{
  const video = $<HTMLVideoElement>('#demo-video');
  const play = $<HTMLButtonElement>('#demo-play');
  const chapters = $$<HTMLButtonElement>('[data-at]');
  if (video) {
    const times = chapters.map((c) => Number(c.dataset.at));
    const start = (at?: number) => {
      if (at !== undefined) video.currentTime = at;
      video.muted = true; video.controls = true;
      void video.play();
      play?.remove();
    };
    play?.addEventListener('click', () => start());
    chapters.forEach((c) => c.addEventListener('click', () => start(Number(c.dataset.at))));
    video.addEventListener('timeupdate', () => {
      const t = video.currentTime;
      let on = 0; times.forEach((s, k) => { if (t >= s) on = k; });
      chapters.forEach((c, k) => {
        c.classList.toggle('on', k === on);
        const end = times[k + 1] ?? video.duration;
        const bar = c.querySelector<HTMLElement>('.prog');
        if (bar) bar.style.width = k === on ? `${Math.min(100, ((t - times[k]) / (end - times[k])) * 100)}%` : k < on ? '100%' : '0';
      });
    });
  }
}

// ---- Footer year ----
$$('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });
