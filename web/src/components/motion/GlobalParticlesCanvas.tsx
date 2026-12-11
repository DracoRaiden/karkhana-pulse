"use client";

import React, { useEffect, useRef } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  phaseSpeed: number;
  tone: "emerald" | "mint" | "amber";
  hasPulseRing: boolean;
  ringPhase: number;
}

const TONE_RGB: Record<Particle["tone"], string> = {
  emerald: "6, 95, 70",
  mint: "16, 185, 129",
  amber: "180, 83, 9",
};

function createParticles(width: number, height: number): Particle[] {
  const isCompact = width < 768;
  const count = isCompact
    ? 20
    : Math.min(46, Math.max(28, Math.round((width * height) / 36000)));

  const particles: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const roll = Math.random();
    const tone: Particle["tone"] =
      roll < 0.5 ? "emerald" : roll < 0.74 ? "mint" : "amber";
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.14 + Math.random() * 0.24;

    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.06,
      radius: 1.4 + Math.random() * 1.9,
      baseAlpha: 0.16 + Math.random() * 0.22,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.008 + Math.random() * 0.012,
      tone,
      hasPulseRing: i % 6 === 0,
      ringPhase: Math.random(),
    });
  }
  return particles;
}

export function GlobalParticlesCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    const finePointerQuery = window.matchMedia("(pointer: fine)");

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let particles: Particle[] = [];
    let rafId = 0;
    let isRunning = false;

    const pointer = { x: -9999, y: -9999, active: false };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(width, height);
    };

    const drawFrame = (animate: boolean) => {
      ctx.clearRect(0, 0, width, height);

      const linkDist = width < 768 ? 92 : 124;
      const linkDistSq = linkDist * linkDist;

      // Update positions & draw faint woven connections
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (animate) {
          p.phase += p.phaseSpeed;
          p.x += p.vx;
          p.y += p.vy;

          // Soft pointer nudge on desktop
          if (pointer.active && finePointerQuery.matches) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 1 && distSq < 150 * 150) {
              const dist = Math.sqrt(distSq);
              const pull = (1 - dist / 150) * 0.012;
              p.x += dx * pull;
              p.y += dy * pull;
            }
          }

          // Wrap softly around viewport edges
          if (p.x < -16) p.x = width + 16;
          if (p.x > width + 16) p.x = -16;
          if (p.y < -16) p.y = height + 16;
          if (p.y > height + 16) p.y = -16;

          if (p.hasPulseRing) {
            p.ringPhase = (p.ringPhase + 0.0038) % 1;
          }
        }

        // Subtle connecting threads between close particles
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < linkDistSq) {
            const strength = 1 - Math.sqrt(distSq) / linkDist;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(6, 95, 70, ${(strength * 0.065).toFixed(3)})`;
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
        }
      }

      // Draw particles & delicate pulse halos
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const rgb = TONE_RGB[p.tone];
        const breathe = animate ? 0.72 + 0.28 * Math.sin(p.phase) : 0.85;
        const alpha = p.baseAlpha * breathe;

        if (p.hasPulseRing && animate) {
          const ringRadius = p.radius + p.ringPhase * 18;
          const ringAlpha = (1 - p.ringPhase) * 0.16;
          if (ringAlpha > 0.01) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, ringRadius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb}, ${ringAlpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // Soft outer glow
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 2.4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.16).toFixed(3)})`;
        ctx.fill();

        // Crisp particle core
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
    };

    const tick = () => {
      if (!isRunning) return;
      drawFrame(true);
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (reducedMotionQuery.matches || document.hidden) {
        drawFrame(false);
        return;
      }
      if (!isRunning) {
        isRunning = true;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stop = () => {
      isRunning = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };

    const handlePointerLeave = () => {
      pointer.active = false;
    };

    const handleMotionChange = () => {
      stop();
      start();
    };

    resize();
    start();

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerleave", handlePointerLeave);
    reducedMotionQuery.addEventListener("change", handleMotionChange);

    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerleave", handlePointerLeave);
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 select-none"
    />
  );
}
