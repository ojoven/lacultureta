/**
 * The privacy policy, in the three languages of the page. Every language has the same sections, in the same order,
 * with the same number of paragraphs and list items (tests/privacy.test.ts checks this), so a change in one language
 * must be made in the others. Text can hold [links](https://…) and `code`.
 * Keep it true: when the website, the notifications or the MCP server start to collect something new, update this file.
 */
export type PrivacyLanguage = 'es' | 'eu' | 'en';
/** A string is a paragraph. An array of strings is a list. */
export type PrivacyBlock = string | string[];
export interface PrivacyPolicy {
  title: string; description: string; updated: string; intro: string; contents: string;
  sections: { id: string; title: string; blocks: PrivacyBlock[] }[];
}

export const privacyUpdated = '2026-12-16';
export const privacyPaths: Record<PrivacyLanguage, string> = { es: '/es/privacidad', eu: '/eu/privacidad', en: '/privacy' };
const issues = '[github.com/ojoven/lacultureta/issues](https://github.com/ojoven/lacultureta/issues)';

const en: PrivacyPolicy = {
  title: 'Privacy',
  description: 'What data La Cultureta collects on the website, in notifications and through its MCP server for AI assistants, and why.',
  updated: 'Last updated: 16 December 2026',
  intro: 'La Cultureta is a cultural agenda for Donostia / San Sebastián. We want to know as little about you as possible. This page explains what data we collect, why, and for how long.',
  contents: 'Contents',
  sections: [
    { id: 'summary', title: 'The short version', blocks: [[
      'There are no accounts, no advertising and no advertising cookies. We do not sell data, and we do not share it for advertising.',
      'Your saved plans and your profile stay in your browser. We do not receive them, unless you turn on notifications.',
      'We count visits with our own analytics tool, without cookies.',
      'When an AI assistant uses our MCP server, we count which tools and filters it uses. We do not receive your conversation.',
    ]] },
    { id: 'controller', title: 'Who is responsible', blocks: [
      'La Cultureta is an independent project made in Donostia. It is responsible for the data that this page describes.',
      `For any question or request about your data, open an issue at ${issues}. Issues are public, so do not write personal data in them. We will answer and tell you how to continue in private.`,
    ] },
    { id: 'visits', title: 'When you visit the website', blocks: [
      'Like almost every website, our web server records each request: your IP address, the date and time, the address of the page, the description of your browser (user agent) and the page you came from. We use these records to keep the website working and secure.',
      'These records are deleted automatically, normally after about one week. Error messages from the application can include the address of a page. They are kept for a few weeks.',
    ] },
    { id: 'analytics', title: 'Visit statistics', blocks: [
      'We use [Rybbit](https://rybbit.com), an open source analytics tool. It runs on our own server, so the data does not go to another company. It does not use cookies.',
      'It records the pages you open, the page you came from, your approximate location (country, region and city, from the IP address), the type of device, the browser, the operating system, the screen size and the language. It also records some actions on the website, such as saving a plan, opening the official link of an event or using a filter, together with the event and its category.',
      'To count visitors without cookies, Rybbit makes a code from your IP address and the description of your browser. With our settings, it does not store your IP address.',
      'The analytics script also saves a random number in the storage of your browser (`rybbit-visitor-id`). With our settings, this number is not sent to us.',
      'The statistics are only for us: they tell us which plans and features are useful.',
    ] },
    { id: 'browser', title: 'What stays in your browser', blocks: [
      'The website saves some data in the local storage of your browser, not in cookies. We do not receive this data. You can delete it with the option of your browser that clears the data of a website.',
      [
        '`lacultureta.saved.v2`: the plans you saved.',
        '`lacultureta.swiped.v1`: the plans you already saw, so that they do not appear again.',
        '`lacultureta.profile.v1`: the cultural profile you chose.',
        '`lacultureta.welcome.v1`: that you already saw the welcome card.',
        '`lacultureta.notifications.v1`: your notification choices.',
        '`lacultureta.notification-invitation.v1`: how many visits and plans you saw, to decide when to suggest notifications.',
        '`lacultureta.push-token.v1`: a random key. Only this browser can use it to change or delete its notifications.',
      ],
      'We do not use cookies for visitors.',
    ] },
    { id: 'notifications', title: 'Notifications', blocks: [
      'Notifications are optional. If you turn them on, your browser gives us a subscription: an address at the push service of your browser (Google, Mozilla, Apple or Microsoft, depending on the browser) and the keys to encrypt the messages.',
      'We store this subscription with your choices: language, profile, categories, types of notification and the IDs of your saved plans. We also store a code that we make from your IP address and a secret key. This code only limits how many subscriptions one connection can create each day. For 90 days, we keep a list of the notifications sent to each subscription, so that we never send the same notification twice.',
      'The push service delivers the message. The content is encrypted, so the push service cannot read it.',
      'When you turn off notifications, we delete the subscription and all its data. When the push service tells us that a subscription is no longer valid, we also delete it.',
    ] },
    { id: 'assistants', title: 'AI assistants and the MCP server', blocks: [
      'AI assistants (for example Claude or ChatGPT) can search our agenda with our MCP server at `lacultureta.com/mcp`, or with our JSON API. The request comes from the app or the service of the assistant, not from your browser. We do not receive your conversation, your name or your account.',
      'For each call to a tool of the MCP server, we record anonymous statistics in Rybbit: the tool, the name of the assistant app (for example `claude-ai`), the language, the filters used (dates, category, venue, neighbourhood, free or family plans) and the number of results. For an event, we also record its ID.',
      'We record whether a search used words, but not the words. We keep the words only when the search found nothing, to learn what is missing from the agenda.',
      'The assistant can also send an optional sentence about the goal of the search, in general terms (for example "Looking for a free family plan on Saturday"). We ask assistants never to include personal data in it. Before we store the sentence, we also remove email addresses, links, IP addresses, ID numbers and other long numbers.',
      'We do not send IP addresses to these statistics. The web server records each request, as described above. For an AI assistant, the IP address is normally the address of the company of the assistant, not yours.',
      'Please do not write personal data in the questions that you ask an assistant about our agenda.',
    ] },
    { id: 'others', title: 'Other services', blocks: [
      'The images of the events load directly from the websites of the organisers. The map view loads map images from [OpenStreetMap](https://osmfoundation.org/wiki/Privacy_Policy). Like any website, these services receive your IP address and the description of your browser.',
      'The links to the pages and tickets of events take you to other websites, with their own privacy policies. Ticket links include our name (`utm_source=lacultureta`), so that the organiser knows where the visit came from.',
      'Our servers are at OVH, in France. OVH stores the data for us, but does not use it.',
    ] },
    { id: 'retention', title: 'Where the data is and how long we keep it', blocks: [
      'All the data is on our servers in France, in the European Union.',
      [
        'Web server records: about one week.',
        'Error messages of the application: a few weeks.',
        'Notification subscriptions: until you turn off notifications, or until the subscription stops working. List of sent notifications: 90 days.',
        'Backups of the database: one copy each day, kept for 14 days. Deleted data disappears from the backups after 14 days at most.',
        'Statistics (website and MCP server): while they are useful to compare how people use the project over time.',
      ],
    ] },
    { id: 'rights', title: 'Legal bases and your rights', blocks: [
      'We use the server records and the statistics because of our legitimate interest in keeping the website secure and making it better (article 6.1.f of the GDPR). Notifications use your consent (article 6.1.a). You can withdraw it at any time: turn off notifications.',
      'You can ask us to access, correct or delete your data, to limit its use, or you can object to its use. Most of this data does not tell us who you are, so we may need your help to find it, for example the date and time of your visit.',
      'You can also make a complaint to the Spanish data protection authority: [Agencia Española de Protección de Datos](https://www.aepd.es).',
    ] },
    { id: 'changes', title: 'Changes', blocks: [
      'If we change how we use data, we will update this page and its date.',
    ] },
  ],
};

const es: PrivacyPolicy = {
  title: 'Privacidad',
  description: 'Qué datos recoge La Cultureta en la web, en los avisos y en su servidor MCP para asistentes de IA, y para qué.',
  updated: 'Última actualización: 16 de diciembre de 2026',
  intro: 'La Cultureta es una agenda cultural de Donostia / San Sebastián. Queremos saber de ti lo mínimo posible. Esta página explica qué datos recogemos, para qué y durante cuánto tiempo.',
  contents: 'Contenido',
  sections: [
    { id: 'summary', title: 'En resumen', blocks: [[
      'No hay cuentas, ni publicidad, ni cookies publicitarias. No vendemos datos ni los compartimos con fines publicitarios.',
      'Tus planes guardados y tu perfil se quedan en tu navegador. No los recibimos, salvo si activas los avisos.',
      'Contamos las visitas con nuestra propia herramienta de estadísticas, sin cookies.',
      'Cuando un asistente de IA usa nuestro servidor MCP, contamos qué herramientas y filtros usa. No recibimos tu conversación.',
    ]] },
    { id: 'controller', title: 'Quién es responsable', blocks: [
      'La Cultureta es un proyecto independiente hecho en Donostia. Es responsable de los datos que describe esta página.',
      `Para cualquier pregunta o solicitud sobre tus datos, abre una incidencia en ${issues}. Las incidencias son públicas, así que no escribas datos personales en ellas. Te responderemos y te diremos cómo continuar en privado.`,
    ] },
    { id: 'visits', title: 'Cuando visitas la web', blocks: [
      'Como casi todas las webs, nuestro servidor registra cada petición: tu dirección IP, la fecha y la hora, la dirección de la página, la descripción de tu navegador (user agent) y la página de la que vienes. Usamos estos registros para que la web funcione y sea segura.',
      'Estos registros se borran automáticamente, normalmente después de una semana. Los mensajes de error de la aplicación pueden incluir la dirección de una página. Se guardan unas semanas.',
    ] },
    { id: 'analytics', title: 'Estadísticas de visitas', blocks: [
      'Usamos [Rybbit](https://rybbit.com), una herramienta de estadísticas de código abierto. Funciona en nuestro propio servidor, así que los datos no van a otra empresa. No usa cookies.',
      'Registra las páginas que abres, la página de la que vienes, tu ubicación aproximada (país, región y ciudad, a partir de la dirección IP), el tipo de dispositivo, el navegador, el sistema operativo, el tamaño de la pantalla y el idioma. También registra algunas acciones en la web, como guardar un plan, abrir el enlace oficial de un evento o usar un filtro, junto con el evento y su categoría.',
      'Para contar visitantes sin cookies, Rybbit crea un código a partir de tu dirección IP y la descripción de tu navegador. Con nuestra configuración, no guarda tu dirección IP.',
      'El script de estadísticas también guarda un número aleatorio en el almacenamiento de tu navegador (`rybbit-visitor-id`). Con nuestra configuración, ese número no se nos envía.',
      'Las estadísticas son solo para nosotros: nos dicen qué planes y funciones son útiles.',
    ] },
    { id: 'browser', title: 'Lo que se queda en tu navegador', blocks: [
      'La web guarda algunos datos en el almacenamiento local de tu navegador, no en cookies. No recibimos estos datos. Puedes borrarlos con la opción de tu navegador que borra los datos de una web.',
      [
        '`lacultureta.saved.v2`: los planes que has guardado.',
        '`lacultureta.swiped.v1`: los planes que ya has visto, para que no vuelvan a aparecer.',
        '`lacultureta.profile.v1`: el perfil cultural que has elegido.',
        '`lacultureta.welcome.v1`: que ya has visto la tarjeta de bienvenida.',
        '`lacultureta.notifications.v1`: tus opciones de avisos.',
        '`lacultureta.notification-invitation.v1`: cuántas visitas y planes has visto, para decidir cuándo proponerte los avisos.',
        '`lacultureta.push-token.v1`: una clave aleatoria. Solo este navegador puede usarla para cambiar o borrar sus avisos.',
      ],
      'No usamos cookies para los visitantes.',
    ] },
    { id: 'notifications', title: 'Avisos', blocks: [
      'Los avisos son opcionales. Si los activas, tu navegador nos da una suscripción: una dirección en el servicio de notificaciones de tu navegador (Google, Mozilla, Apple o Microsoft, según el navegador) y las claves para cifrar los mensajes.',
      'Guardamos esta suscripción con tus opciones: idioma, perfil, categorías, tipos de aviso y los identificadores de tus planes guardados. También guardamos un código que creamos a partir de tu dirección IP y una clave secreta. Este código solo limita cuántas suscripciones puede crear una conexión cada día. Durante 90 días guardamos una lista de los avisos enviados a cada suscripción, para no enviar nunca el mismo aviso dos veces.',
      'El servicio de notificaciones entrega el mensaje. El contenido está cifrado, así que ese servicio no puede leerlo.',
      'Cuando desactivas los avisos, borramos la suscripción y todos sus datos. Cuando el servicio de notificaciones nos dice que una suscripción ya no es válida, también la borramos.',
    ] },
    { id: 'assistants', title: 'Asistentes de IA y servidor MCP', blocks: [
      'Los asistentes de IA (por ejemplo, Claude o ChatGPT) pueden buscar en nuestra agenda con nuestro servidor MCP en `lacultureta.com/mcp`, o con nuestra API JSON. La petición viene de la aplicación o del servicio del asistente, no de tu navegador. No recibimos tu conversación, tu nombre ni tu cuenta.',
      'Por cada llamada a una herramienta del servidor MCP, guardamos estadísticas anónimas en Rybbit: la herramienta, el nombre de la aplicación del asistente (por ejemplo, `claude-ai`), el idioma, los filtros usados (fechas, categoría, lugar, barrio, planes gratis o en familia) y el número de resultados. En el caso de un evento, también su identificador.',
      'Guardamos si una búsqueda ha usado palabras, pero no las palabras. Solo guardamos las palabras cuando la búsqueda no encuentra nada, para saber qué falta en la agenda.',
      'El asistente también puede enviar una frase opcional sobre el objetivo de la búsqueda, en términos generales (por ejemplo, "Busca un plan gratis en familia para el sábado"). Pedimos a los asistentes que nunca incluyan datos personales. Antes de guardar la frase, también quitamos direcciones de correo, enlaces, direcciones IP, números de DNI y otros números largos.',
      'No enviamos direcciones IP a estas estadísticas. El servidor web registra cada petición, como se explica arriba. En el caso de un asistente de IA, la dirección IP suele ser la de la empresa del asistente, no la tuya.',
      'Por favor, no escribas datos personales en las preguntas que hagas a un asistente sobre nuestra agenda.',
    ] },
    { id: 'others', title: 'Otros servicios', blocks: [
      'Las imágenes de los eventos se cargan directamente desde las webs de los organizadores. La vista de mapa carga las imágenes del mapa desde [OpenStreetMap](https://osmfoundation.org/wiki/Privacy_Policy). Como cualquier web, estos servicios reciben tu dirección IP y la descripción de tu navegador.',
      'Los enlaces a las páginas y entradas de los eventos te llevan a otras webs, con sus propias políticas de privacidad. Los enlaces de entradas incluyen nuestro nombre (`utm_source=lacultureta`), para que el organizador sepa de dónde viene la visita.',
      'Nuestros servidores están en OVH, en Francia. OVH guarda los datos para nosotros, pero no los usa.',
    ] },
    { id: 'retention', title: 'Dónde están los datos y cuánto tiempo los guardamos', blocks: [
      'Todos los datos están en nuestros servidores de Francia, en la Unión Europea.',
      [
        'Registros del servidor web: una semana, aproximadamente.',
        'Mensajes de error de la aplicación: unas semanas.',
        'Suscripciones a los avisos: hasta que desactives los avisos o la suscripción deje de funcionar. Lista de avisos enviados: 90 días.',
        'Copias de seguridad de la base de datos: una copia cada día, que se guarda 14 días. Los datos borrados desaparecen de las copias en 14 días como máximo.',
        'Estadísticas (web y servidor MCP): mientras sean útiles para comparar cómo se usa el proyecto a lo largo del tiempo.',
      ],
    ] },
    { id: 'rights', title: 'Bases legales y tus derechos', blocks: [
      'Usamos los registros del servidor y las estadísticas por nuestro interés legítimo en mantener la web segura y mejorarla (artículo 6.1.f del RGPD). Los avisos se basan en tu consentimiento (artículo 6.1.a). Puedes retirarlo cuando quieras: desactiva los avisos.',
      'Puedes pedirnos acceder a tus datos, corregirlos o borrarlos, limitar su uso u oponerte a él. La mayoría de estos datos no nos dicen quién eres, así que quizá necesitemos tu ayuda para encontrarlos, por ejemplo la fecha y la hora de tu visita.',
      'También puedes presentar una reclamación ante la [Agencia Española de Protección de Datos](https://www.aepd.es).',
    ] },
    { id: 'changes', title: 'Cambios', blocks: [
      'Si cambiamos cómo usamos los datos, actualizaremos esta página y su fecha.',
    ] },
  ],
};

const eu: PrivacyPolicy = {
  title: 'Pribatutasuna',
  description: 'Zer datu biltzen dituen La Culturetak webgunean, abisuetan eta AA laguntzaileentzako MCP zerbitzarian, eta zertarako.',
  updated: 'Azken eguneratzea: 2026ko abenduaren 16a',
  intro: 'La Cultureta Donostiako kultur agenda bat da. Zutaz ahalik eta gutxien jakin nahi dugu. Orri honek azaltzen du zer datu biltzen ditugun, zertarako eta zenbat denboraz.',
  contents: 'Edukia',
  sections: [
    { id: 'summary', title: 'Laburbilduz', blocks: [[
      'Ez dago konturik, ez publizitaterik, ez publizitate-cookierik. Ez ditugu datuak saltzen, ezta publizitaterako partekatzen ere.',
      'Gordetako planak eta zure profila zure arakatzailean geratzen dira. Ez ditugu jasotzen, abisuak aktibatzen badituzu izan ezik.',
      'Bisitak gure estatistika-tresnarekin zenbatzen ditugu, cookierik gabe.',
      'AA laguntzaile batek gure MCP zerbitzaria erabiltzen duenean, zer tresna eta iragazki erabiltzen dituen zenbatzen dugu. Ez dugu zure elkarrizketa jasotzen.',
    ]] },
    { id: 'controller', title: 'Nor da arduraduna', blocks: [
      'La Cultureta Donostian egindako proiektu independente bat da. Orri honetan azaltzen diren datuen arduraduna da.',
      `Zure datuei buruzko edozein galdera edo eskaerarako, ireki gai bat hemen: ${issues}. Gaiak publikoak dira; beraz, ez idatzi datu pertsonalik. Erantzun egingo dizugu, eta pribatuan nola jarraitu esango dizugu.`,
    ] },
    { id: 'visits', title: 'Webgunea bisitatzen duzunean', blocks: [
      'Ia webgune guztietan bezala, gure zerbitzariak eskaera bakoitza erregistratzen du: zure IP helbidea, data eta ordua, orriaren helbidea, zure arakatzailearen deskribapena (user agent) eta zein orritatik zatozen. Erregistro hauek webgunea ondo eta seguru ibiltzeko erabiltzen ditugu.',
      'Erregistro hauek automatikoki ezabatzen dira, normalean astebete ondoren. Aplikazioaren errore-mezuek orri baten helbidea izan dezakete. Aste batzuetan gordetzen dira.',
    ] },
    { id: 'analytics', title: 'Bisiten estatistikak', blocks: [
      '[Rybbit](https://rybbit.com) erabiltzen dugu, kode irekiko estatistika-tresna bat. Gure zerbitzarian dabil; beraz, datuak ez doaz beste enpresa batera. Ez du cookierik erabiltzen.',
      'Hau erregistratzen du: irekitzen dituzun orriak, zein orritatik zatozen, gutxi gorabeherako kokapena (herrialdea, eskualdea eta hiria, IP helbidetik abiatuta), gailu mota, arakatzailea, sistema eragilea, pantailaren tamaina eta hizkuntza. Webguneko ekintza batzuk ere erregistratzen ditu, adibidez plan bat gordetzea, ekitaldi baten esteka ofiziala irekitzea edo iragazki bat erabiltzea, ekitaldiarekin eta haren kategoriarekin batera.',
      'Bisitariak cookierik gabe zenbatzeko, Rybbitek kode bat sortzen du zure IP helbidetik eta arakatzailearen deskribapenetik. Gure konfigurazioarekin, ez du zure IP helbidea gordetzen.',
      'Estatistika-scriptak ausazko zenbaki bat ere gordetzen du zure arakatzailearen biltegian (`rybbit-visitor-id`). Gure konfigurazioarekin, zenbaki hori ez zaigu bidaltzen.',
      'Estatistikak guretzat bakarrik dira: zer plan eta funtzio diren erabilgarriak esaten digute.',
    ] },
    { id: 'browser', title: 'Zure arakatzailean geratzen dena', blocks: [
      'Webguneak datu batzuk gordetzen ditu zure arakatzailearen biltegi lokalean, ez cookietan. Ez ditugu datu hauek jasotzen. Ezaba ditzakezu, webgune baten datuak ezabatzeko arakatzailearen aukerarekin.',
      [
        '`lacultureta.saved.v2`: gorde dituzun planak.',
        '`lacultureta.swiped.v1`: dagoeneko ikusi dituzun planak, berriro ager ez daitezen.',
        '`lacultureta.profile.v1`: aukeratu duzun kultur profila.',
        '`lacultureta.welcome.v1`: ongietorri-txartela ikusi duzula.',
        '`lacultureta.notifications.v1`: zure abisu-aukerak.',
        '`lacultureta.notification-invitation.v1`: zenbat bisita eta plan ikusi dituzun, abisuak noiz proposatu erabakitzeko.',
        '`lacultureta.push-token.v1`: ausazko gako bat. Arakatzaile honek bakarrik erabil dezake bere abisuak aldatzeko edo ezabatzeko.',
      ],
      'Ez dugu cookierik erabiltzen bisitarientzat.',
    ] },
    { id: 'notifications', title: 'Abisuak', blocks: [
      'Abisuak hautazkoak dira. Aktibatzen badituzu, zure arakatzaileak harpidetza bat ematen digu: helbide bat zure arakatzailearen jakinarazpen-zerbitzuan (Google, Mozilla, Apple edo Microsoft, arakatzailearen arabera) eta mezuak zifratzeko gakoak.',
      'Harpidetza hau zure aukerekin batera gordetzen dugu: hizkuntza, profila, kategoriak, abisu motak eta gordetako planen identifikatzaileak. Zure IP helbidetik eta gako sekretu batetik sortzen dugun kode bat ere gordetzen dugu. Kode honek konexio batek egunean zenbat harpidetza sor ditzakeen mugatzen du, besterik ez. 90 egunez, harpidetza bakoitzari bidalitako abisuen zerrenda gordetzen dugu, abisu bera inoiz bi aldiz ez bidaltzeko.',
      'Jakinarazpen-zerbitzuak entregatzen du mezua. Edukia zifratuta dago; beraz, zerbitzu horrek ezin du irakurri.',
      'Abisuak desaktibatzen dituzunean, harpidetza eta haren datu guztiak ezabatzen ditugu. Jakinarazpen-zerbitzuak harpidetza bat jada baliozkoa ez dela esaten digunean, hura ere ezabatzen dugu.',
    ] },
    { id: 'assistants', title: 'AA laguntzaileak eta MCP zerbitzaria', blocks: [
      'AA laguntzaileek (adibidez, Claudek edo ChatGPTk) gure agendan bila dezakete gure MCP zerbitzariarekin (`lacultureta.com/mcp`) edo gure JSON APIarekin. Eskaera laguntzailearen aplikaziotik edo zerbitzutik dator, ez zure arakatzailetik. Ez dugu jasotzen zure elkarrizketa, zure izena edo zure kontua.',
      'MCP zerbitzariaren tresna bati egindako dei bakoitzeko, estatistika anonimoak gordetzen ditugu Rybbiten: tresna, laguntzailearen aplikazioaren izena (adibidez, `claude-ai`), hizkuntza, erabilitako iragazkiak (datak, kategoria, lekua, auzoa, doako planak edo familientzakoak) eta emaitza kopurua. Ekitaldi baten kasuan, haren identifikatzailea ere bai.',
      'Bilaketa batek hitzak erabili dituen gordetzen dugu, baina ez hitzak. Hitzak bilaketak ezer aurkitzen ez duenean bakarrik gordetzen ditugu, agendan zer falta den jakiteko.',
      'Laguntzaileak esaldi hautazko bat ere bidal dezake, bilaketaren helburua modu orokorrean azaltzeko (adibidez, "Larunbaterako doako familia-plan baten bila"). Laguntzaileei eskatzen diegu inoiz datu pertsonalik ez sartzeko. Esaldia gorde aurretik, helbide elektronikoak, estekak, IP helbideak, NAN zenbakiak eta beste zenbaki luze batzuk kentzen ditugu.',
      'Ez dugu IP helbiderik bidaltzen estatistika hauetara. Web zerbitzariak eskaera bakoitza erregistratzen du, goian azaldu bezala. AA laguntzaile baten kasuan, IP helbidea laguntzailearen enpresarena izaten da normalean, ez zurea.',
      'Mesedez, ez idatzi datu pertsonalik gure agendari buruz laguntzaile bati egiten dizkiozun galderetan.',
    ] },
    { id: 'others', title: 'Beste zerbitzu batzuk', blocks: [
      'Ekitaldien irudiak antolatzaileen webguneetatik kargatzen dira zuzenean. Mapa-ikuspegiak [OpenStreetMap](https://osmfoundation.org/wiki/Privacy_Policy)-etik kargatzen ditu maparen irudiak. Edozein webgunetan bezala, zerbitzu hauek zure IP helbidea eta arakatzailearen deskribapena jasotzen dituzte.',
      'Ekitaldien orrietarako eta sarreretarako estekek beste webgune batzuetara eramaten zaituzte, beren pribatutasun-politikekin. Sarreren estekek gure izena daramate (`utm_source=lacultureta`), antolatzaileak jakin dezan bisita nondik datorren.',
      'Gure zerbitzariak OVHn daude, Frantzian. OVHk datuak guretzat gordetzen ditu, baina ez ditu erabiltzen.',
    ] },
    { id: 'retention', title: 'Non dauden datuak eta zenbat denboraz gordetzen ditugun', blocks: [
      'Datu guztiak gure Frantziako zerbitzarietan daude, Europar Batasunean.',
      [
        'Web zerbitzariaren erregistroak: astebete inguru.',
        'Aplikazioaren errore-mezuak: aste batzuk.',
        'Abisuen harpidetzak: abisuak desaktibatu arte, edo harpidetzak funtzionatzeari utzi arte. Bidalitako abisuen zerrenda: 90 egun.',
        'Datu-basearen babeskopiak: kopia bat egunero, 14 egunez gordeta. Ezabatutako datuak gehienez 14 egunean desagertzen dira babeskopietatik.',
        'Estatistikak (webgunea eta MCP zerbitzaria): proiektuaren erabilera denboran zehar alderatzeko erabilgarriak diren bitartean.',
      ],
    ] },
    { id: 'rights', title: 'Oinarri juridikoak eta zure eskubideak', blocks: [
      'Zerbitzariaren erregistroak eta estatistikak gure interes legitimoagatik erabiltzen ditugu: webgunea seguru mantentzea eta hobetzea (DBEOren 6.1.f artikulua). Abisuak zure baimenean oinarritzen dira (6.1.a artikulua). Nahi duzunean kendu dezakezu baimena: desaktibatu abisuak.',
      'Zure datuak eskuratzeko, zuzentzeko edo ezabatzeko eska diezaguekezu, baita haien erabilera mugatzeko edo horren aurka egiteko ere. Datu horietako gehienek ez digute esaten nor zaren; beraz, baliteke zure laguntza behar izatea haiek aurkitzeko, adibidez zure bisitaren data eta ordua.',
      'Erreklamazio bat ere aurkez dezakezu [Agencia Española de Protección de Datos](https://www.aepd.es) erakundean.',
    ] },
    { id: 'changes', title: 'Aldaketak', blocks: [
      'Datuak erabiltzeko modua aldatzen badugu, orri hau eta haren data eguneratuko ditugu.',
    ] },
  ],
};

export const privacyPolicies: Record<PrivacyLanguage, PrivacyPolicy> = { es, eu, en };
