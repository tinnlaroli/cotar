import { CircleQuestionMark } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Logo } from '../components/Logo.tsx';
import { BottomSheet } from '../components/ui.tsx';
import { AccountSheet } from '../features/account/AccountSheet.tsx';
import { HelpSheet } from '../features/help/HelpSheet.tsx';
import { setDirection } from '../lib/motion.ts';

export function Header({ user }: { user: { name: string; email: string } }) {
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  return (
    <header className="vt-header border-b border-subtle">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2 sm:px-6">
        <Link to="/" viewTransition onClick={() => setDirection('back')} className="flex min-h-11 items-center"><Logo className="h-9 w-auto" /></Link>
        <div className="flex items-center gap-2">
        <button type="button" onClick={() => setHelp(true)} className="btn-text"><CircleQuestionMark />Ayuda</button>
        <button type="button" onClick={() => setOpen(true)} aria-label="Tu cuenta"
          className="press grid size-11 place-items-center rounded-full border border-subtle bg-surface font-display font-bold">
          {user.name.charAt(0).toUpperCase()}
        </button>
        </div>
      </div>
      <BottomSheet open={help} onClose={() => setHelp(false)} title="¿Cómo se hace?">
        <HelpSheet onLeave={() => setHelp(false)} />
      </BottomSheet>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={user.name}>
        <AccountSheet email={user.email} />
      </BottomSheet>
    </header>
  );
}
