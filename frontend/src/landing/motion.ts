/**
 * Home page motion, built with GSAP + ScrollTrigger + DrawSVG.
 * - Hero: lines rise in, the three phones fan out, the line drawing draws itself.
 * - Scrolling: phones drift apart (parallax), sections and cards rise in, numbers count up,
 *   the demo video panel grows into place, the laptop screenshot tilts flat.
 * People who ask their device for less motion get the finished page with no animation.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);

const fmt = new Intl.NumberFormat('en-IN');
const q = <T extends Element = HTMLElement>(s: string) => Array.from(document.querySelectorAll<T>(s));

export function startMotion() {
  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    document.documentElement.classList.add('lp-motion');
    const ease = 'power3.out';

    // ---------- hero ----------
    const tl = gsap.timeline({ defaults: { ease } });
    tl.fromTo('[data-hero]', { autoAlpha: 0, y: 34 }, { autoAlpha: 1, y: 0, duration: 0.9, stagger: 0.09 })
      .fromTo('.lp-hero-c', { y: 140, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1.1 }, 0.25)
      .fromTo('.lp-hero-l', { y: 160, rotate: 0, xPercent: 0, autoAlpha: 0 }, { y: 0, rotate: -9, xPercent: -78, autoAlpha: 1, duration: 1.2 }, 0.45)
      .fromTo('.lp-hero-r', { y: 160, rotate: 0, xPercent: 0, autoAlpha: 0 }, { y: 0, rotate: 9, xPercent: 78, autoAlpha: 1, duration: 1.2 }, 0.45)
      .fromTo('.lp-stage .lp-float', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, stagger: 0.15 }, 1.1);

    q<SVGElement>('svg.draw').forEach((svg) => {
      const strokes = svg.querySelectorAll('path:not(.nodraw), line, polyline, circle, ellipse, rect');
      const fills = svg.querySelectorAll('.fade');
      const inHero = !!svg.closest('.lp-stage');
      const t = gsap.timeline(inHero ? { delay: 0.5 } : { scrollTrigger: { trigger: svg, start: 'top 85%' } });
      t.fromTo(strokes, { drawSVG: '0%' }, { drawSVG: '100%', duration: inHero ? 2.2 : 1.6, ease: 'power2.inOut', stagger: inHero ? 0.012 : 0.04 })
      if (fills.length) t.fromTo(fills, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8 }, '-=0.9');
    });

    // Phones drift apart as you scroll past the hero. (The inner element moves, so this never
    // fights the intro above, which moves the outer one.)
    const drift = { trigger: '.lp-stage', start: 'top 40%', end: 'bottom top', scrub: 0.6 };
    gsap.to('.lp-hero-l > .lp-phone-wrap', { x: -40, rotate: -4, y: 30, ease: 'none', scrollTrigger: drift });
    gsap.to('.lp-hero-r > .lp-phone-wrap', { x: 40, rotate: 4, y: 30, ease: 'none', scrollTrigger: drift });
    gsap.to('.lp-hero-c > .lp-phone-wrap', { y: -60, ease: 'none', scrollTrigger: drift });

    // ---------- sections ----------
    q('[data-reveal]').forEach((el) => {
      gsap.fromTo(el, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.9, ease, scrollTrigger: { trigger: el, start: 'top 88%' } });
    });
    q('[data-stagger]').forEach((group) => {
      gsap.fromTo(group.children, { autoAlpha: 0, y: 36 }, {
        autoAlpha: 1, y: 0, duration: 0.7, ease, stagger: 0.07,
        scrollTrigger: { trigger: group, start: 'top 86%' },
      });
    });
    // Floating cards outside the hero (story, tabs) fade in with their section.
    q('.lp-float').filter((f) => !f.closest('.lp-stage')).forEach((f) => {
      gsap.fromTo(f, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, scrollTrigger: { trigger: f, start: 'top 92%' } });
    });

    // story phone: a gentle rise while the steps scroll
    q('.story-step h3').forEach((h) => {
      gsap.fromTo(h, { autoAlpha: 0.2, x: -24 }, { autoAlpha: 1, x: 0, duration: 0.8, ease, scrollTrigger: { trigger: h, start: 'top 75%' } });
    });

    // demo panel grows into place; laptop tilts flat
    q('[data-scale]').forEach((el) => {
      gsap.fromTo(el, { scale: 0.92, borderRadius: 48 }, { scale: 1, borderRadius: 32, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 35%', scrub: 0.5 } });
    });
    q('[data-tilt]').forEach((el) => {
      gsap.fromTo(el, { rotateX: 16, y: 40, transformPerspective: 1400, transformOrigin: '50% 100%' }, { rotateX: 0, y: 0, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 30%', scrub: 0.5 } });
    });

    // ---------- numbers ----------
    q('[data-count]').forEach((el) => {
      const to = Number(el.dataset.count); const prefix = el.dataset.prefix ?? ''; const o = { v: 0 };
      gsap.to(o, { v: to, duration: 1.4, ease: 'power2.out', delay: el.closest('.lp-stage') ? 1.4 : 0,
        scrollTrigger: el.closest('.lp-stage') ? undefined : { trigger: el, start: 'top 90%' },
        onUpdate: () => { el.textContent = prefix + fmt.format(Math.round(o.v)); } });
    });

    // Images that load late change the page height: keep trigger positions right.
    window.addEventListener('load', () => ScrollTrigger.refresh());
  });

  mm.add('(prefers-reduced-motion: reduce)', () => {
    // Final positions, no movement.
    gsap.set('.lp-hero-l', { rotate: -9, xPercent: -78 });
    gsap.set('.lp-hero-r', { rotate: 9, xPercent: 78 });
  });
}
