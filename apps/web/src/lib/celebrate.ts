export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = ['--brand-primary', '--accent-before', '--accent-selected'];

/** Confeti con la paleta de Cotar. Solo para logros: terminar una etapa o guardar la primera foto. */
export function celebrate(from?: Element | null) {
  if (calm()) return;
  const box = from?.getBoundingClientRect();
  const [x, y] = box ? [box.left + box.width / 2, box.top + box.height / 2] : [innerWidth / 2, innerHeight / 3];
  for (let i = 0; i < 32; i++) {
    const bit = document.createElement('span');
    bit.className = 'confetti';
    bit.setAttribute('aria-hidden', 'true');
    Object.assign(bit.style, { left: `${x}px`, top: `${y}px`, background: `var(${COLORS[i % 3]})`, borderRadius: i % 4 ? '2px' : '50%' });
    document.body.append(bit);
    const angle = (i / 32) * 2 * Math.PI;
    const reach = 70 + Math.random() * 110;
    const [dx, dy, spin] = [Math.cos(angle) * reach, Math.sin(angle) * reach - 60, Math.random() * 720 - 360];
    const done = () => bit.remove();
    bit.animate([
      { transform: 'scale(0.3)', opacity: 1, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' },
      { transform: `translate(${dx}px, ${dy}px) rotate(${spin}deg)`, opacity: 1, offset: 0.45, easing: 'ease-in' },
      { transform: `translate(${dx * 1.15}px, ${dy + 220}px) rotate(${spin * 2}deg)`, opacity: 0 },
    ], { duration: 1200 + Math.random() * 500 }).finished.then(done, done);
  }
}
