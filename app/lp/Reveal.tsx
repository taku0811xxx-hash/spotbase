"use client";

// data-reveal を付けた要素を、画面に入ったときに一度だけふわっと表示する(LPとアンケート)。
// サーバーの出力は表示状態。読み込み完了後に、画面より下にある要素だけを隠す。
import { useEffect } from "react";
import "./reveal.css";

const STAGGER_MS = 80;
const STATE = "data-reveal-state";

export default function Reveal() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let observer: IntersectionObserver | undefined;
    const timers: number[] = [];
    const start = () => {
      observer = new IntersectionObserver((entries) => {
        const rows = new Map<number, number>(); // 同じ行(上端が同じ)の何番目か
        for (const { target, isIntersecting, boundingClientRect, rootBounds } of entries) {
          const el = target as HTMLElement;
          if (!isIntersecting) {
            // 画面より下だけを隠す。上にある(通り過ぎた)要素はそのまま
            if (!el.hasAttribute(STATE) && boundingClientRect.top >= (rootBounds?.bottom ?? innerHeight)) el.setAttribute(STATE, "out");
            else if (!el.hasAttribute(STATE)) observer?.unobserve(el);
            continue;
          }
          observer?.unobserve(el);
          if (el.getAttribute(STATE) !== "out") continue; // 最初から見えていた要素は動かさない
          const top = Math.round(boundingClientRect.top);
          const order = rows.get(top) ?? 0;
          rows.set(top, order + 1);
          el.style.transitionDelay = `${order * STAGGER_MS}ms`;
          el.setAttribute(STATE, "in");
          timers.push(window.setTimeout(() => {
            el.removeAttribute(STATE);
            el.style.transitionDelay = "";
          }, order * STAGGER_MS + 700));
        }
      });
      document.querySelectorAll("[data-reveal]").forEach((el) => observer?.observe(el));
    };
    // 読み込み完了まで待つ(アンカーやスクロール位置の復元が終わってから判定する)
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      observer?.disconnect();
      timers.forEach(clearTimeout);
      document.querySelectorAll(`[${STATE}]`).forEach((el) => el.removeAttribute(STATE));
    };
  }, []);
  return null;
}
