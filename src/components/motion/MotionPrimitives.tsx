import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';

/* ============================================================================
   Spring Physics Presets
   ============================================================================ */

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 30,
  mass: 0.72,
};

export const SPRING_FLUID = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 28,
  mass: 0.85,
};

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 220,
  damping: 26,
  mass: 1,
};

/* ============================================================================
   1. Ambient Particle & Architectural Grid Pulse Canvas
   ============================================================================ */

interface AmbientGridBackdropProps {
  variant?: 'light' | 'hero';
  className?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
}

export function AmbientGridBackdrop({
  variant = 'light',
  className = '',
}: AmbientGridBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mouse = { x: -9999, y: -9999, active: false };
    let particles: Particle[] = [];

    const setup = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(rect.width, 1);
      height = Math.max(rect.height, 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = variant === 'hero' ? 24 : 28;
      particles = Array.from({ length: count }, (_, i) => ({
        x: ((i * 137.5) % 100) * (width / 100),
        y: ((i * 73.1) % 100) * (height / 100),
        vx: (Math.sin(i * 1.9) * 0.24) || 0.14,
        vy: (Math.cos(i * 2.3) * 0.22) || -0.12,
        r: variant === 'hero' ? 1.4 + (i % 3) * 0.65 : 1.3 + (i % 3) * 0.5,
        phase: i * 0.8,
      }));
    };

    setup();

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x >= -80 && x <= width + 80 && y >= -80 && y <= height + 80) {
        mouse.x = x;
        mouse.y = y;
        mouse.active = true;
      } else {
        mouse.active = false;
      }
    };

    const onResize = () => setup();

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    const drawFrame = (now: number) => {
      const t = now * 0.001;
      ctx.clearRect(0, 0, width, height);

      // 1) Architectural dot grid with subtle wave & pointer proximity pulse
      const spacing = variant === 'hero' ? 38 : 44;
      const cols = Math.ceil(width / spacing);
      const rows = Math.ceil(height / spacing);
      const maxInfluence = 150;

      for (let gx = 0; gx <= cols; gx++) {
        const px = gx * spacing;
        for (let gy = 0; gy <= rows; gy++) {
          const py = gy * spacing;
          const wave = reducedMotion
            ? 0.5
            : 0.5 + 0.5 * Math.sin(t * 1.15 + gx * 0.42 + gy * 0.36);

          let proximity = 0;
          if (mouse.active && !reducedMotion) {
            const dx = px - mouse.x;
            const dy = py - mouse.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < maxInfluence * maxInfluence) {
              proximity = 1 - Math.sqrt(distSq) / maxInfluence;
            }
          }

          const alpha =
            variant === 'hero'
              ? 0.09 + wave * 0.1 + proximity * 0.35
              : 0.07 + wave * 0.07 + proximity * 0.24;
          const dotRadius = 1.05 + proximity * 1.35;

          ctx.fillStyle =
            variant === 'hero'
              ? `rgba(186, 224, 255, ${alpha.toFixed(3)})`
              : `rgba(29, 95, 209, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, dotRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2) Floating ambient particles & subtle geometric constellation links
      if (!reducedMotion) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.x += p.vx + Math.sin(t * 0.7 + p.phase) * 0.12;
          p.y += p.vy + Math.cos(t * 0.65 + p.phase) * 0.12;

          if (mouse.active) {
            const dx = p.x - mouse.x;
            const dy = p.y - mouse.y;
            const d = Math.hypot(dx, dy);
            if (d > 1 && d < 120) {
              const force = (1 - d / 120) * 0.55;
              p.x += (dx / d) * force;
              p.y += (dy / d) * force;
            }
          }

          if (p.x < -12) p.x = width + 12;
          if (p.x > width + 12) p.x = -12;
          if (p.y < -12) p.y = height + 12;
          if (p.y > height + 12) p.y = -12;

          const pulse = 0.55 + 0.45 * Math.sin(t * 1.8 + p.phase);
          ctx.fillStyle =
            variant === 'hero'
              ? `rgba(125, 211, 252, ${(0.22 + pulse * 0.25).toFixed(3)})`
              : `rgba(59, 130, 246, ${(0.12 + pulse * 0.16).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();

          for (let j = i + 1; j < particles.length; j++) {
            const q = particles[j];
            const dist = Math.hypot(p.x - q.x, p.y - q.y);
            if (dist < 115) {
              const lineAlpha = (1 - dist / 115) * (variant === 'hero' ? 0.16 : 0.08);
              ctx.strokeStyle =
                variant === 'hero'
                  ? `rgba(147, 197, 253, ${lineAlpha.toFixed(3)})`
                  : `rgba(29, 95, 209, ${lineAlpha.toFixed(3)})`;
              ctx.lineWidth = 0.75;
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(q.x, q.y);
              ctx.stroke();
            }
          }
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
    };
  }, [reducedMotion, variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}

/* ============================================================================
   2. Glassmorphism & Dynamic Blur Shift Surface
   ============================================================================ */

interface DynamicGlassSurfaceProps {
  children: ReactNode;
  className?: string;
  tone?: 'light' | 'dark';
}

export function DynamicGlassSurface({
  children,
  className = '',
  tone = 'light',
}: DynamicGlassSurfaceProps) {
  const reducedMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const scrollShiftX = useTransform(scrollY, [0, 900], [18, 82]);
  const pointerX = useMotionValue(50);
  const pointerY = useMotionValue(20);
  const smoothX = useSpring(pointerX, SPRING_GENTLE);
  const smoothY = useSpring(pointerY, SPRING_GENTLE);

  const sheenBg = useMotionTemplate`radial-gradient(460px circle at ${smoothX}% ${smoothY}%, ${
    tone === 'dark' ? 'rgba(124, 192, 255, 0.16)' : 'rgba(59, 130, 246, 0.11)'
  }, transparent 68%)`;

  const scrollLightBg = useMotionTemplate`linear-gradient(115deg, transparent 0%, ${
    tone === 'dark' ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.65)'
  } ${scrollShiftX}%, transparent 100%)`;

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pointerX.set(((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100);
    pointerY.set(((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100);
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      className={`relative overflow-hidden backdrop-blur-xl ${className}`}
    >
      {!reducedMotion && (
        <>
          <motion.div
            aria-hidden="true"
            style={{ background: scrollLightBg }}
            className="pointer-events-none absolute inset-0 opacity-70"
          />
          <motion.div
            aria-hidden="true"
            style={{ background: sheenBg }}
            className="pointer-events-none absolute inset-0"
          />
        </>
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/* ============================================================================
   3. Magnetic Cursor & Hover Glow Button
   ============================================================================ */

interface MagneticButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  strength?: number;
  glowColor?: string;
}

export function MagneticButton({
  children,
  className = '',
  strength = 7,
  glowColor = 'rgba(124, 192, 255, 0.32)',
  onMouseMove,
  onMouseLeave,
  disabled,
  type = 'button',
  ...rest
}: MagneticButtonProps) {
  const reducedMotion = useReducedMotion();
  const tx = useMotionValue(0);
  const ty = useMotionValue(0);
  const springX = useSpring(tx, SPRING_SNAPPY);
  const springY = useSpring(ty, SPRING_SNAPPY);

  const glowX = useMotionValue(-200);
  const glowY = useMotionValue(-200);
  const [hovered, setHovered] = useState(false);

  const spotlight = useMotionTemplate`radial-gradient(120px circle at ${glowX}px ${glowY}px, ${glowColor}, transparent 72%)`;

  const handleMove = (e: ReactMouseEvent<HTMLButtonElement>) => {
    onMouseMove?.(e);
    if (reducedMotion || disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    glowX.set(relX);
    glowY.set(relY);

    const normX = (relX / Math.max(rect.width, 1) - 0.5) * 2;
    const normY = (relY / Math.max(rect.height, 1) - 0.5) * 2;
    tx.set(normX * strength);
    ty.set(normY * strength);
  };

  const handleLeave = (e: ReactMouseEvent<HTMLButtonElement>) => {
    onMouseLeave?.(e);
    setHovered(false);
    tx.set(0);
    ty.set(0);
  };

  return (
    <motion.button
      type={type}
      disabled={disabled}
      style={reducedMotion ? undefined : { x: springX, y: springY }}
      whileTap={reducedMotion || disabled ? undefined : { scale: 0.96 }}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`relative overflow-hidden [&>*:not([data-magnetic-glow])]:relative [&>*:not([data-magnetic-glow])]:z-10 ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {!reducedMotion && (
        <motion.span
          data-magnetic-glow="true"
          aria-hidden="true"
          style={{ background: spotlight }}
          animate={{ opacity: hovered ? 1 : 0 }}
          transition={{ duration: 0.18 }}
          className="pointer-events-none absolute inset-0 z-0"
        />
      )}
      {children}
    </motion.button>
  );
}

/* ============================================================================
   4. Hover Glow Spotlight Card
   ============================================================================ */

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  glowColor?: string;
  onClick?: () => void;
  magnetic?: boolean;
}

export function SpotlightCard({
  children,
  className = '',
  glowColor = 'rgba(59, 130, 246, 0.16)',
  onClick,
  magnetic = false,
}: SpotlightCardProps) {
  const reducedMotion = useReducedMotion();
  const mouseX = useMotionValue(-300);
  const mouseY = useMotionValue(-300);
  const magX = useMotionValue(0);
  const magY = useMotionValue(0);
  const smoothMagX = useSpring(magX, SPRING_SNAPPY);
  const smoothMagY = useSpring(magY, SPRING_SNAPPY);
  const [hovered, setHovered] = useState(false);

  const spotlight = useMotionTemplate`radial-gradient(240px circle at ${mouseX}px ${mouseY}px, ${glowColor}, transparent 74%)`;

  const handleMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    mouseX.set(x);
    mouseY.set(y);
    if (magnetic) {
      magX.set(((x / Math.max(rect.width, 1)) - 0.5) * 6);
      magY.set(((y / Math.max(rect.height, 1)) - 0.5) * 6);
    }
  };

  const handleLeave = () => {
    setHovered(false);
    magX.set(0);
    magY.set(0);
  };

  return (
    <motion.div
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={magnetic && !reducedMotion ? { x: smoothMagX, y: smoothMagY } : undefined}
      whileHover={reducedMotion ? undefined : { y: -2 }}
      transition={SPRING_SNAPPY}
      className={`relative overflow-hidden ${className}`}
    >
      {!reducedMotion && (
        <motion.div
          aria-hidden="true"
          style={{ background: spotlight }}
          animate={{ opacity: hovered ? 1 : 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none absolute inset-0 z-0"
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

/* ============================================================================
   5. Parallax & 3D Tilt Card (True Z-Depth + Specular Glass Glare)
   ============================================================================ */

interface Tilt3DCardProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  glowColor?: string;
  enableScanline?: boolean;
  onClick?: () => void;
}

export function Tilt3DCard({
  children,
  className = '',
  maxTilt = 7,
  glowColor = 'rgba(124, 192, 255, 0.22)',
  enableScanline = false,
  onClick,
}: Tilt3DCardProps) {
  const reducedMotion = useReducedMotion();
  const rotX = useMotionValue(0);
  const rotY = useMotionValue(0);
  const springRotX = useSpring(rotX, SPRING_FLUID);
  const springRotY = useSpring(rotY, SPRING_FLUID);

  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const [hovered, setHovered] = useState(false);

  const glareBg = useMotionTemplate`radial-gradient(320px circle at ${glareX}% ${glareY}%, ${glowColor}, transparent 68%)`;

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const py = (e.clientY - rect.top) / Math.max(rect.height, 1);

    rotY.set((px - 0.5) * maxTilt * 2);
    rotX.set((0.5 - py) * maxTilt * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    rotX.set(0);
    rotY.set(0);
  };

  return (
    <div style={{ perspective: 1050 }} className="w-full h-full">
      <motion.div
        onClick={onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={
          reducedMotion
            ? undefined
            : {
                rotateX: springRotX,
                rotateY: springRotY,
                transformStyle: 'preserve-3d',
              }
        }
        whileTap={onClick && !reducedMotion ? { scale: 0.985 } : undefined}
        className={`relative will-change-transform ${className}`}
      >
        {!reducedMotion && (
          <motion.div
            aria-hidden="true"
            style={{ background: glareBg }}
            animate={{ opacity: hovered ? 1 : 0 }}
            transition={{ duration: 0.22 }}
            className="pointer-events-none absolute inset-0 z-20 rounded-[inherit]"
          />
        )}
        {enableScanline && <HudScanOverlay />}
        <div
          className="relative z-10 h-full"
          style={reducedMotion ? undefined : { transform: 'translateZ(16px)' }}
        >
          {children}
        </div>
      </motion.div>
    </div>
  );
}

/* ============================================================================
   6. Scramble / Decrypt Text Reveal
   ============================================================================ */

interface ScrambleTextProps {
  text: string;
  className?: string;
  durationMs?: number;
  charset?: 'auto' | 'digits' | 'alpha';
}

const DIGIT_POOL = '0123456789';
const ALPHA_POOL = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz0123456789';

export function ScrambleText({
  text,
  className = '',
  durationMs = 420,
  charset = 'auto',
}: ScrambleTextProps) {
  const reducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    if (reducedMotion || !text) {
      setDisplay(text);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const chars = Array.from(text);

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const revealedCount = Math.floor(progress * chars.length);

      let out = '';
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        if (i < revealedCount || /[\s.,:%·\-/()Rp]/.test(ch)) {
          out += ch;
        } else {
          const isDigit = /\d/.test(ch);
          const pool =
            charset === 'digits' || (charset === 'auto' && isDigit) ? DIGIT_POOL : ALPHA_POOL;
          const idx = Math.floor((now * 0.045 + i * 7.3) % pool.length);
          out += pool[idx];
        }
      }
      setDisplay(out);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplay(text);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [text, durationMs, charset, reducedMotion]);

  return <span className={className}>{display}</span>;
}

/* ============================================================================
   7. HUD Scanning Line Overlay & Radar Pulse Beacon
   ============================================================================ */

export function HudScanOverlay({ className = '' }: { className?: string }) {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit] ${className}`}
    >
      {/* Horizontal moving scanline beam */}
      <div className="animate-hud-scan absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-sky-300/18 to-transparent">
        <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-sky-300/60 to-transparent mt-8" />
      </div>
      {/* Subtle architectural corner reticle ticks */}
      <span className="absolute left-3 top-3 h-2.5 w-2.5 border-l border-t border-sky-300/35 rounded-tl-sm" />
      <span className="absolute right-3 top-3 h-2.5 w-2.5 border-r border-t border-sky-300/35 rounded-tr-sm" />
      <span className="absolute left-3 bottom-3 h-2.5 w-2.5 border-l border-b border-sky-300/35 rounded-bl-sm" />
      <span className="absolute right-3 bottom-3 h-2.5 w-2.5 border-r border-b border-sky-300/35 rounded-br-sm" />
    </div>
  );
}

interface RadarPulseBeaconProps {
  color?: 'emerald' | 'amber' | 'rose' | 'sky';
  size?: 'sm' | 'md';
  className?: string;
  label?: string;
}

export function RadarPulseBeacon({
  color = 'emerald',
  size = 'sm',
  className = '',
  label,
}: RadarPulseBeaconProps) {
  const palette = useMemo(() => {
    switch (color) {
      case 'amber':
        return { core: 'bg-amber-400', ring: 'border-amber-400/75' };
      case 'rose':
        return { core: 'bg-rose-500', ring: 'border-rose-400/80' };
      case 'sky':
        return { core: 'bg-sky-400', ring: 'border-sky-300/80' };
      default:
        return { core: 'bg-emerald-400', ring: 'border-emerald-400/75' };
    }
  }, [color]);

  const dim = size === 'md' ? 'h-2.5 w-2.5' : 'h-2 w-2';

  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label}
      className={`relative inline-flex items-center justify-center shrink-0 ${dim} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`animate-radar-ring absolute inset-0 rounded-full border ${palette.ring}`}
      />
      <span
        aria-hidden="true"
        className={`animate-radar-ring-delayed absolute inset-0 rounded-full border ${palette.ring}`}
      />
      <span className={`relative rounded-full ${dim} ${palette.core}`} />
    </span>
  );
}

/* ============================================================================
   8. Micro-interactions & Spring Physics: Progress Bar, Loading Bar, Switch, Modals
   ============================================================================ */

interface SpringProgressBarProps {
  value: number;
  trackClassName?: string;
  fillClassName?: string;
}

export function SpringProgressBar({
  value,
  trackClassName = 'h-2 w-full overflow-hidden rounded-full bg-white/15',
  fillClassName = 'h-full rounded-full bg-emerald-400',
}: SpringProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={trackClassName}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={SPRING_FLUID}
        style={{ transformOrigin: 'left center' }}
        className={`${fillClassName} w-full`}
      />
    </div>
  );
}

export function TopLoadingBar({ active }: { active: boolean }) {
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          aria-hidden="true"
          className="no-print fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-blue-200/40 pointer-events-none"
        >
          <div className="animate-loading-sweep h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-[#2563eb] to-sky-400" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface SpringSwitchProps {
  checked: boolean;
  onToggle: () => void;
  onLabel?: string;
  offLabel?: string;
  title?: string;
  ariaLabel: string;
  layoutId?: string;
}

export function SpringSwitch({
  checked,
  onToggle,
  onLabel = 'ON',
  offLabel = 'OFF',
  title,
  ariaLabel,
  layoutId = 'spring-switch-thumb',
}: SpringSwitchProps) {
  return (
    <motion.button
      type="button"
      onClick={onToggle}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={checked}
      whileTap={{ scale: 0.94 }}
      className="relative inline-flex items-center rounded-full bg-white/95 p-0.5 text-[11px] font-bold shadow-sm cursor-pointer select-none"
    >
      <span
        className={`relative z-10 rounded-full px-2.5 py-1 transition-colors duration-150 ${
          checked ? 'text-white' : 'text-slate-500'
        }`}
      >
        {checked && (
          <motion.span
            layoutId={layoutId}
            transition={SPRING_SNAPPY}
            className="absolute inset-0 -z-10 rounded-full bg-[#2a75df] shadow-sm"
          />
        )}
        {onLabel}
      </span>
      <span
        className={`relative z-10 rounded-full px-2.5 py-1 transition-colors duration-150 ${
          !checked ? 'text-white' : 'text-slate-500'
        }`}
      >
        {!checked && (
          <motion.span
            layoutId={layoutId}
            transition={SPRING_SNAPPY}
            className="absolute inset-0 -z-10 rounded-full bg-[#122d55] shadow-sm"
          />
        )}
        {offLabel}
      </span>
    </motion.button>
  );
}

interface SpringModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}

export function SpringModal({
  open,
  onClose,
  children,
  maxWidthClass = 'max-w-md',
}: SpringModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1933]/50 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} rounded-3xl bg-white/95 backdrop-blur-xl border border-blue-100/90 shadow-2xl`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface SpringDrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function SpringDrawer({ open, onClose, children }: SpringDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#0a1933]/45 backdrop-blur-md sm:items-stretch"
        >
          <motion.div
            initial={{ x: '100%', opacity: 0.7 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.7 }}
            transition={SPRING_FLUID}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-white/95 backdrop-blur-xl p-6 shadow-2xl border-l border-blue-100 sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-3xl space-y-4"
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
