"use client";
import { useEffect } from "react";

/**
 * Scroll and entrance motion for marketing pages, with GSAP. Progressive enhancement only: the server renders every
 * element in its final state, so with JavaScript off, or with "reduce motion" set, nothing is hidden or moved.
 *
 *   data-hero          children with data-hero-item enter in order on load
 *   data-reveal        rises into place when scrolled into view (batched, so a row arrives as a group)
 *   data-count         counts up from 0 to its value when seen (data-decimals, data-suffix optional)
 *   data-seq           children with data-seq-item light up one after another, with data-seq-line drawn between
 *   data-parallax      drifts slightly against the scroll (value = strength, e.g. "0.08")
 *   data-stamp         a verdict that lands with a small scale-in once its card is visible
 */
export function Motion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cleanup = () => {};
    let cancelled = false;
    (async () => {
      const { gsap } = await import("gsap");
      const { ScrollTrigger } = await import("gsap/ScrollTrigger");
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      const ctx = gsap.context(() => {
        // Hero: staggered entrance.
        document.querySelectorAll<HTMLElement>("[data-hero]").forEach((hero) => {
          // Movement only, no fade: text is never shown at partial contrast.
          gsap.from(hero.querySelectorAll("[data-hero-item]"), { y: 28, duration: 0.9, ease: "power3.out", stagger: 0.09, delay: 0.05, clearProps: "transform" });
        });

        // Reveal on scroll, batched per viewport entry.
        const reveal = gsap.utils.toArray<HTMLElement>("[data-reveal]").filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.9);
        // Opacity (not visibility): content stays in the accessibility tree while it waits off-screen.
        gsap.set(reveal, { y: 36, opacity: 0 });
        ScrollTrigger.batch(reveal, {
          start: "top 88%",
          once: true,
          onEnter: (els) => gsap.to(els, { y: 0, opacity: 1, duration: 0.8, ease: "power3.out", stagger: 0.08, overwrite: true, clearProps: "transform,opacity" }),
        });

        // Count-up numbers.
        gsap.utils.toArray<HTMLElement>("[data-count]").forEach((el) => {
          const to = Number(el.dataset.count);
          if (!Number.isFinite(to)) return;
          const dec = Number(el.dataset.decimals ?? 0);
          const suffix = el.dataset.suffix ?? "";
          const final = el.textContent ?? "";
          const o = { v: 0 };
          ScrollTrigger.create({
            trigger: el,
            start: "top 90%",
            once: true,
            onEnter: () =>
              gsap.to(o, {
                v: to,
                duration: 1.4,
                ease: "power2.out",
                onUpdate: () => (el.textContent = `${o.v.toFixed(dec)}${suffix}`),
                onComplete: () => (el.textContent = final),
              }),
          });
        });

        // Sequences: steps light up in order, a line draws between them.
        gsap.utils.toArray<HTMLElement>("[data-seq]").forEach((seq) => {
          const items = seq.querySelectorAll<HTMLElement>("[data-seq-item]");
          const lines = seq.querySelectorAll<HTMLElement>("[data-seq-line]");
          const tl = gsap.timeline({ scrollTrigger: { trigger: seq, start: "top 80%", once: true } });
          gsap.set(lines, { scaleX: 0, transformOrigin: "left center" });
          items.forEach((it, i) => {
            tl.from(it, { opacity: 0, y: 10, duration: 0.45, ease: "power2.out", clearProps: "transform,opacity" }, i === 0 ? 0 : ">-0.05");
            if (lines[i]) tl.to(lines[i], { scaleX: 1, duration: 0.35, ease: "power1.inOut" }, ">-0.1");
          });
        });

        // Verdict stamps.
        gsap.utils.toArray<HTMLElement>("[data-stamp]").forEach((el) => {
          gsap.from(el, { scale: 1.6, opacity: 0, duration: 0.5, ease: "back.out(2.2)", delay: Number(el.dataset.stamp || 0), scrollTrigger: { trigger: el, start: "top 85%", once: true }, clearProps: "transform,opacity" });
        });

        // Gentle parallax.
        gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((el) => {
          const k = Number(el.dataset.parallax || 0.08);
          gsap.to(el, { yPercent: -100 * k, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: 0.6 } });
        });
      });
      cleanup = () => ctx.revert();
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, []);
  return null;
}
