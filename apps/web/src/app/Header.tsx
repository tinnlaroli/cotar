import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Logo } from '../components/Logo.tsx';
import { BottomSheet, FormError } from '../components/ui.tsx';
import { isActive } from '../features/upload/queue.ts';
import { uploads, useUploads } from '../features/upload/uploads.ts';
import { api } from '../lib/api.ts';
import { setDirection } from '../lib/motion.ts';
import { queryClient } from './query.ts';

export function Header({ user }: { user: { name: string; email: string } }) {
  const [open, setOpen] = useState(false);
  const pending = useUploads().some(isActive);
  const logout = useMutation({
    mutationFn: (path: string) => api(null, 'POST', path),
    onSuccess: () => { uploads.reset(); queryClient.clear(); window.location.assign('/'); },
  });
  return (
    <header className="vt-header border-b border-subtle">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2 sm:px-6">
        <Link to="/" viewTransition onClick={() => setDirection('back')} className="flex min-h-11 items-center"><Logo className="h-9 w-auto" /></Link>
        <button type="button" onClick={() => setOpen(true)} aria-label="Tu cuenta"
          className="press grid size-11 place-items-center rounded-full border border-subtle bg-surface font-display font-bold">
          {user.name.charAt(0).toUpperCase()}
        </button>
      </div>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={user.name}>
        <p className="-mt-2 mb-5 break-all text-muted">{user.email}</p>
        {pending && <p className="mb-4 rounded-xl bg-selected p-3 font-medium">Hay fotos subiendo. Si sales ahora, se cancelan.</p>}
        <FormError error={logout.error} />
        <div className="grid gap-3">
          <button type="button" className="btn btn-quiet" disabled={logout.isPending}
            onClick={() => logout.mutate('/auth/logout')}>Salir</button>
          <button type="button" className="btn btn-quiet" disabled={logout.isPending}
            onClick={() => logout.mutate('/auth/logout-all')}>Salir en todos los dispositivos</button>
        </div>
      </BottomSheet>
    </header>
  );
}
