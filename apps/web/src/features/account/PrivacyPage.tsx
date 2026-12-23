import { Logo } from '../../components/Logo.tsx';

const SECTIONS: [string, string[]][] = [
  ['Qué guardamos', [
    'Tu nombre y correo, y lo que tú agregas: fotos, fechas, textos, notas, ubicación de la obra y compras.',
    'Tus fotos se guardan completas. El archivo original puede incluir las coordenadas donde se tomó; Cotar no las lee ni las muestra, y las quita de las vistas que ves en la app y en el enlace público.',
  ]],
  ['Para qué', ['Solo para que puedas guardar, ordenar, comparar, descargar y compartir tus obras. No vendemos tus datos, no mostramos anuncios y no usamos tus fotos para entrenar sistemas.']],
  ['Quién más interviene', [
    'Cloudinary almacena las fotos y procesa sus vistas. También usamos proveedores para alojar la app y la base de datos, y para enviar tu código de acceso. Pueden estar fuera de México.',
    'Si activas un enlace público, cualquiera que lo tenga verá la obra hasta que lo apagues.',
  ]],
  ['Cuánto tiempo', [
    'Mientras tengas cuenta. Lo que envías a la papelera se borra de la app a los 30 días.',
    'Las copias de respaldo pueden conservar por más tiempo archivos ya borrados. Sirven solo para recuperar información ante una falla.',
  ]],
  ['Tus derechos', [
    'Puedes ver, corregir y descargar tu información desde la app, y eliminar tu cuenta desde el botón con tu inicial. Para ejercer tus derechos de acceso, rectificación, cancelación u oposición, escribe a quien administra este servicio.',
  ]],
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 pt-6 pb-16">
      <a href="/" className="inline-flex min-h-11 items-center" aria-label="Ir a Cotar"><Logo className="h-9 w-auto" /></a>
      <h1 className="mt-6 text-3xl">Aviso de privacidad</h1>
      <p className="mt-4 rounded-xl bg-selected p-3 font-medium">Borrador para uso personal y familiar. Falta agregar los datos de la persona responsable y su revisión legal antes de abrir Cotar a otras personas.</p>
      {SECTIONS.map(([title, body]) => (
        <section key={title} className="mt-8">
          <h2 className="text-xl">{title}</h2>
          {body.map((text) => <p key={text} className="mt-2 leading-relaxed">{text}</p>)}
        </section>
      ))}
    </main>
  );
}
