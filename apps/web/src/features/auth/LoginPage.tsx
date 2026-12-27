import { sessionResponse } from '@cotar/shared';
import { LogIn, Mail } from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { queryClient } from '../../app/query.ts';
import { BeforeAfterScene } from '../../components/BeforeAfterScene.tsx';
import { Logo } from '../../components/Logo.tsx';
import { FormError } from '../../components/ui.tsx';
import { api, ApiError } from '../../lib/api.ts';

export function LoginPage() {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [askName, setAskName] = useState(false);

  const send = useMutation({
    mutationFn: () => api(null, 'POST', '/auth/code', { email }),
    onSuccess: () => { setStep('code'); setCode(''); setAskName(false); verify.reset(); },
  });
  const verify = useMutation({
    mutationFn: () => api(sessionResponse, 'POST', '/auth/verify', { email, code, ...(askName ? { name } : {}) }),
    onSuccess: () => queryClient.resetQueries(),
    onError: (err) => { if (err instanceof ApiError && err.code === 'NAME_REQUIRED') setAskName(true); },
  });
  const nameNeeded = verify.error instanceof ApiError && verify.error.code === 'NAME_REQUIRED';
  const submit = (e: FormEvent) => { e.preventDefault(); if (step === 'email') send.mutate(); else verify.mutate(); };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <Logo className="logo-in -ml-1 h-16 w-auto self-start" />
      {step === 'email' && <BeforeAfterScene className="rise mt-6" />}
      <div key={`${step}${askName}`} className="step">
      <h1 className="mt-6 text-3xl leading-tight">
        {step === 'email' ? 'Las fotos de tu obra, en orden.' : askName ? '¿Cómo te llamas?' : 'Escribe tu código'}
      </h1>
      <p className="mt-2 text-muted">
        {step === 'email' ? 'Entra con tu correo. Te mandamos un código, sin contraseñas.'
          : askName ? 'Es tu primera vez aquí. Con tu nombre queda lista tu cuenta.'
            : <>Si <strong className="break-all text-ink">{email}</strong> puede entrar, le llegará un código de 6 dígitos. Si no lo ves, búscalo en correo no deseado.</>}
      </p>
      <form onSubmit={submit} className="mt-8 grid gap-4">
        {step === 'email' && (
          <label className="grid gap-1.5 font-medium">Correo
            <input className="field" type="email" autoComplete="email" required maxLength={254} autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {step === 'code' && !askName && (
          <label className="grid gap-1.5 font-medium">Código
            <input className="field tabular text-center text-2xl tracking-[0.4em]" inputMode="numeric"
              autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
        )}
        {askName && (
          <label className="grid gap-1.5 font-medium">Nombre
            <input className="field" autoComplete="name" required maxLength={120} autoFocus
              value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <FormError error={send.error ?? (nameNeeded ? null : verify.error)} />
        <button className="btn btn-primary" disabled={send.isPending || verify.isPending}>
          {step === 'email' ? <><Mail />Enviar código</> : askName ? 'Crear cuenta' : <><LogIn />Entrar</>}
        </button>
      </form>
      </div>
      <p className="mt-6 text-sm text-muted">Al entrar aceptas que guardemos tus fotos como dice el <a href="/privacidad" className="font-semibold text-brand underline underline-offset-4">aviso de privacidad</a>.</p>
      {step === 'code' && (
        <div className="mt-4 flex flex-wrap justify-between gap-x-4">
          <button type="button" className="btn-text" disabled={send.isPending} onClick={() => send.mutate()}>Enviar otro código</button>
          <button type="button" className="btn-text" onClick={() => { setStep('email'); setAskName(false); verify.reset(); }}>Cambiar correo</button>
        </div>
      )}
    </main>
  );
}
