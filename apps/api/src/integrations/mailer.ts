import type { Config } from '../config.ts';

export interface Mailer { sendCode(to: string, code: string): Promise<void> }

export function createMailer(config: Config): Mailer {
  if (!config.RESEND_API_KEY || !config.MAIL_FROM) {
    // config.ts impide llegar aquí en producción.
    return {
      async sendCode(to, code) {
        console.log(`\n  ┌─ Código de acceso (solo desarrollo)\n  │  ${to}\n  └─ ${code}\n`);
      },
    };
  }
  return {
    async sendCode(to, code) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: config.MAIL_FROM, to: [to], subject: 'Tu código para entrar a Cotar',
          text: `Tu código es ${code}. Vence en 10 minutos.\n\nSi no lo pediste, ignora este correo.`,
        }),
      });
      if (!res.ok) throw new Error(`El servicio de correo respondió ${res.status}`);
    },
  };
}
