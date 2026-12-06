/**
 * InfoPagesDefaults.gs — Texto de fábrica de las páginas informativas (privacidad y términos).
 *
 * Cada elemento: [ícono, título, contenido, título en inglés, contenido en inglés].
 * El primero de cada página es su encabezado (contenido = subtítulo).
 * Se copia a la pestaña «Páginas informativas» al crearla (menú Gymbars → Crear pestañas
 * faltantes); desde ahí se edita. Este archivo solo se usa si la pestaña no tiene filas.
 *
 * En el texto: **negrita**, [texto](https://…), líneas con «• » para listas y una línea vacía
 * entre párrafos. {nombre}, {telefono}, {whatsapp}, {direcciones} y {sitio} salen de la pestaña
 * «Sitio»; una línea cuyo dato está vacío no se muestra.
 */
function gbInfoDefaults_() {
  var updated = 'Última actualización: 6 de diciembre de 2026';
  var updatedEn = 'Last updated: December 6, 2026';
  var contact = [
    'fa-phone', 'Contacto',
    'Teléfono: **{telefono}**\nWhatsApp: **{whatsapp}**\nDirección: {direcciones}\nSitio web: {sitio}\n\nTambién puedes preguntar en la recepción del gimnasio.',
    'Contact',
    'Phone: **{telefono}**\nWhatsApp: **{whatsapp}**\nAddress: {direcciones}\nWebsite: {sitio}\n\nYou can also ask at the gym front desk.'
  ];

  return {
    'privacy': [
      ['', 'Aviso de privacidad', updated, 'Privacy notice', updatedEn],
      ['fa-database', 'Qué datos guardamos',
        '• Datos de registro: nombre, apellidos, número de DPI, fecha de nacimiento, género, teléfono, correo e idioma preferido.\n' +
        '• Membresía y pagos: mensualidad, día de pago, estado de la membresía y pagos realizados.\n' +
        '• Asistencia: fecha y hora de cada ingreso registrado con tu código QR.\n' +
        '• Progreso: medidas corporales, peso, evaluaciones físicas y puntajes de retos, solo si decides hacerlos.\n' +
        '• Visitas de un día: nombre, teléfono y monto pagado.\n' +
        '• Personal del gimnasio: el correo de Google con el que inicia sesión en el panel.',
        'What data we keep',
        '• Registration details: first and last name, DPI number, date of birth, gender, phone, email and preferred language.\n' +
        '• Membership and payments: monthly fee, payment day, membership status and payments made.\n' +
        '• Attendance: date and time of each check-in made with your QR code.\n' +
        '• Progress: body measurements, weight, fitness assessments and challenge scores, only if you choose to do them.\n' +
        '• Day passes: name, phone and amount paid.\n' +
        '• Gym staff: the Google email they use to sign in to the admin panel.'],
      ['fa-bullseye', 'Para qué los usamos',
        '• Administrar tu membresía, registrar tus pagos y entregarte comprobantes.\n' +
        '• Controlar el ingreso al gimnasio con tu carnet y código QR.\n' +
        '• Dar seguimiento a tu progreso y preparar tus reportes de medidas y evaluaciones.\n' +
        '• Enviarte recordatorios de pago, comprobantes y reportes por WhatsApp o correo.\n' +
        '• Organizar retos y rankings de asistencia dentro del gimnasio.\n\n' +
        'No vendemos ni alquilamos tus datos, y no los usamos para publicidad de terceros.',
        'What we use it for',
        '• Managing your membership, recording your payments and giving you receipts.\n' +
        '• Checking you in at the gym with your member card and QR code.\n' +
        '• Tracking your progress and preparing your measurement and assessment reports.\n' +
        '• Sending you payment reminders, receipts and reports by WhatsApp or email.\n' +
        '• Running challenges and attendance rankings inside the gym.\n\n' +
        'We do not sell or rent your data, and we do not use it for third-party advertising.'],
      ['fa-lock', 'Dónde se guardan y quién los ve',
        'Los datos se guardan en Google Sheets y Google Drive, en la cuenta de {nombre}. Solo el personal autorizado puede verlos desde el panel de administración.\n\n' +
        'Los comprobantes, carnets y reportes se comparten con enlaces privados que solo conoce quien los recibe. Esas páginas nunca muestran tu DPI.\n\n' +
        'Para funcionar usamos servicios de terceros: Google (sitio, hojas de cálculo, inicio de sesión y Google Wallet si agregas tu carnet), WhatsApp cuando te escribimos por ese medio y Cloudflare para el dominio. Cada uno trata los datos según sus propias políticas.',
        'Where it is stored and who sees it',
        'Data is stored in Google Sheets and Google Drive, in the {nombre} account. Only authorized staff can see it from the admin panel.\n\n' +
        'Receipts, member cards and reports are shared through private links that only the recipient knows. Those pages never show your DPI.\n\n' +
        'To work, we use third-party services: Google (website, spreadsheets, sign-in, and Google Wallet if you add your member card), WhatsApp when we message you there, and Cloudflare for the domain. Each one handles data under its own policies.'],
      ['fa-clock', 'Cuánto tiempo los guardamos',
        'Mientras tu membresía esté activa y, después, el tiempo necesario para la contabilidad del gimnasio y las obligaciones legales. Si pides que borremos tus datos, lo hacemos, salvo lo que la ley nos obligue a conservar.',
        'How long we keep it',
        'While your membership is active and, afterwards, for as long as the gym\'s accounting and legal obligations require. If you ask us to delete your data, we do, except what the law requires us to keep.'],
      ['fa-user-check', 'Tus derechos',
        'Puedes pedir en cualquier momento ver tus datos, corregirlos, borrarlos o dejar de recibir mensajes. Escríbenos con los datos de contacto de esta página.',
        'Your rights',
        'You can ask at any time to see your data, correct it, delete it or stop receiving messages. Reach us with the contact details on this page.'],
      ['fa-child', 'Menores de edad',
        'Las personas menores de 18 años necesitan la autorización de su madre, padre o encargado para inscribirse y para que guardemos sus datos.',
        'Minors',
        'People under 18 need permission from a parent or guardian to sign up and for us to keep their data.'],
      ['fa-globe', 'Este sitio web',
        'El sitio no usa cookies de publicidad ni de seguimiento. Tu navegador solo guarda el idioma que eliges. Cuando el personal inicia sesión con Google en el panel, solo recibimos el correo de su cuenta.',
        'This website',
        'The website uses no advertising or tracking cookies. Your browser only stores the language you choose. When staff sign in to the panel with Google, we only receive their account email.'],
      contact
    ],
    'terms': [
      ['', 'Términos y condiciones', updated, 'Terms and conditions', updatedEn],
      ['fa-id-card', 'Membresía',
        '• Al inscribirte aceptas estos términos y las normas del gimnasio.\n' +
        '• Tus datos de registro deben ser verdaderos y estar al día.\n' +
        '• Tu carnet y tu código QR son personales e intransferibles. Si otra persona los usa, la membresía puede suspenderse.',
        'Membership',
        '• By signing up you accept these terms and the gym rules.\n' +
        '• Your registration details must be true and up to date.\n' +
        '• Your member card and QR code are personal and non-transferable. If someone else uses them, the membership may be suspended.'],
      ['fa-money-bill', 'Pagos',
        '• La mensualidad se paga a más tardar en tu día de pago.\n' +
        '• Si el pago se atrasa, el acceso puede suspenderse hasta que te pongas al día.\n' +
        '• Los pagos no son reembolsables, salvo que el gimnasio lo acuerde contigo por escrito.\n' +
        '• Las visitas de un día se pagan antes de entrenar.\n' +
        '• El gimnasio puede cambiar sus precios avisando con anticipación.',
        'Payments',
        '• The monthly fee is due on your payment day at the latest.\n' +
        '• If a payment is late, access may be suspended until you catch up.\n' +
        '• Payments are non-refundable unless the gym agrees otherwise with you in writing.\n' +
        '• Day passes are paid before training.\n' +
        '• The gym may change its prices with advance notice.'],
      ['fa-heart-pulse', 'Salud y seguridad',
        '• Consulta a tu médico antes de empezar a entrenar, sobre todo si tienes una lesión o una condición de salud.\n' +
        '• Avisa a tu entrenador de cualquier lesión, dolor o malestar.\n' +
        '• Sigue las indicaciones del personal y usa el equipo de forma correcta.\n' +
        '• Entrenas bajo tu propia responsabilidad. El gimnasio no responde por lesiones causadas por no seguir las indicaciones o por usar mal el equipo.',
        'Health and safety',
        '• Check with your doctor before you start training, especially if you have an injury or a health condition.\n' +
        '• Tell your coach about any injury, pain or discomfort.\n' +
        '• Follow the staff\'s instructions and use the equipment correctly.\n' +
        '• You train at your own risk. The gym is not liable for injuries caused by ignoring instructions or misusing equipment.'],
      ['fa-dumbbell', 'Normas del gimnasio',
        '• Trata con respeto a las demás personas y al personal.\n' +
        '• Devuelve pesas, barras y discos a su lugar al terminar.\n' +
        '• Usa ropa y calzado deportivos y lleva tu toalla.\n' +
        '• El gimnasio no se hace responsable por objetos perdidos u olvidados.\n' +
        '• Quien no respete estas normas puede perder su membresía.',
        'Gym rules',
        '• Treat other people and the staff with respect.\n' +
        '• Put dumbbells, bars and plates back when you finish.\n' +
        '• Wear sports clothes and shoes, and bring your towel.\n' +
        '• The gym is not responsible for lost or forgotten items.\n' +
        '• Anyone who does not follow these rules may lose their membership.'],
      ['fa-calendar-days', 'Horario',
        'El horario publicado en el sitio puede cambiar por días festivos, mantenimiento o eventos. Avisaremos los cambios en el sitio o en nuestras redes.',
        'Schedule',
        'The schedule on the website may change for holidays, maintenance or events. We will announce changes on the website or on our social media.'],
      ['fa-globe', 'Uso del sitio web',
        'La información del sitio, como horarios, rutinas y precios, puede cambiar sin previo aviso. El código del sitio se publica con licencia MIT; el nombre, el logo y las fotos de {nombre} no se pueden usar sin permiso.',
        'Use of the website',
        'Information on the website, such as schedules, routines and prices, may change without notice. The website code is published under the MIT license; the {nombre} name, logo and photos may not be used without permission.'],
      ['fa-scale-balanced', 'Cambios y ley aplicable',
        'Podemos actualizar esta página; la fecha de arriba indica la última versión. Estos términos se rigen por las leyes de la República de Guatemala.',
        'Changes and governing law',
        'We may update this page; the date at the top shows the latest version. These terms are governed by the laws of the Republic of Guatemala.'],
      contact
    ]
  };
}
