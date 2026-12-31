// The Borea marketing page in both of the app's languages.
//
// Borea ships in English and Canadian French, so the site does too. The French
// is the app's register: vouvoiement, déjeuner/dîner/souper for the meals,
// guillemets with their spacing. Do not edit it into France French: "souper"
// is deliberate.
//
// Every number on the page is one worked example (1,850 kcal, 180/140/80 g),
// the same person the app's design was drawn with. If you change a meal, the
// day still has to add up: live.tsx does the sums from DAY and DINNERS.
//
// What the page says about data has to match the app's own consent screen
// (borea-ios, GateViews.swift). Change one, change the other.

export const APP_STORE_URL = 'https://apps.apple.com/us/app/borea/id6799219647'

// Absolute rather than relative, because this page is served from two hosts:
// boreaapp.com (via rewrites in next.config.mjs) and clarendon.dev/borea. A
// relative /fr resolves on the first and 404s on the second.
export const EN_URL = 'https://boreaapp.com/'
export const FR_URL = 'https://boreaapp.com/fr'
export const PRIVACY_URL = 'https://boreaapp.com/privacy'
export const TERMS_URL = 'https://boreaapp.com/terms'

// Borea has its own domain, so it gets its own tab icon rather than the
// Clarendon "C" from the root layout.
export const BOREA_ICONS = {
  icon: [
    { url: '/borea-favicon-32.png', type: 'image/png', sizes: '32x32' },
    { url: '/borea-favicon.ico', sizes: '48x48' },
  ],
  apple: '/borea-apple-touch-icon.png',
}

export const SOCIAL = [
  { name: 'Instagram', url: 'https://www.instagram.com/boreaapp/' },
  { name: 'TikTok', url: 'https://www.tiktok.com/@boreaapp' },
  { name: 'Threads', url: 'https://www.threads.com/@boreaapp' },
  { name: 'Facebook', url: 'https://www.facebook.com/boreaapp' },
]

/** kcal, protein, carbs, fat */
export type Food = [number, number, number, number]
export const TARGET: Food = [1850, 180, 140, 80]
export const DAY: Food[] = [
  [380, 32, 42, 9],
  [160, 30, 4, 3],
  [640, 52, 58, 22],
]
export const DINNERS: Food[] = [
  [540, 48, 34, 23],
  [560, 50, 36, 24],
  [550, 49, 33, 25],
]

type Step = { time: string; h: string; said?: string; p: string }
type Ask = { q: string; a: string; p: string; chart: 'protein' | 'weight' | 'none'; chartTitle?: string; act?: string; done?: string; undo?: string }
type Shot = { h: string; p: string }
/** A name with its value, or with only the unit where the page counts the value up. */
type Row = { n: string; v: string }
export type PaceKey = 'on' | 'behind' | 'fast'
type Pace = { tab: string; h: string; p: string; offer?: string; offerNote?: string }

export type Copy = {
  htmlLang: string
  locale: 'en-US' | 'fr-CA'
  badge: string
  voice: string
  otherLang: { label: string; name: string; href: string; hreflang: string }
  meta: { title: string; description: string; og: string }
  nav: { day: string; coach: string; plan: string; photos: string; health: string; pricing: string; menu: string }
  hero: { h1: string; p: string; coach: string; jump: [string, string, string]; note: string }
  get: string
  glass: { left: string; protein: string; carbs: string; fat: string; of: string; example: string }
  day: { steps: [Step, Step, Step, Step]; balance: Step; dinners: [string, string, string]; pick: string; evening: Step }
  coach: { h2: string; p: string; can: string[]; thinking: string; pick: string; asks: Ask[]; note: string; target: string; protein: string; weight: string }
  plan: {
    h2: string; p: string; pick: string; paces: Record<PaceKey, Pace>; coachPick: string
    start: string; goal: string; unit: string; chart: string; hear: string; stop: string; quote: string
  }
  photos: { h2: string; p: string; steps: [Shot, Shot, Shot]; pick: string; clip: string; compare: string; drag: string; note: string; alt: string }
  health: {
    weigh: { h: string; again: string; weight: string; steps: [Shot, Shot, Shot] }
    h2: string; p: string; reads: string; writes: string; inRows: Row[]; setup: string; hand: string
    sendFood: string; outRows: Row[]; sendFat: string; fat: string; note: string
  }
  scan: { h2: string; p: string; label: string; lean: string; fat: string; bone: string }
  duo: { h2: string; p: string; alt: string; todayAlt: string; monthAlt: string }
  more: { h2: string; items: { h: string; p: string }[] }
  privacy: { h2: string; p: string[]; cta: string }
  pricing: { h2: string; p: string; month: string; monthAmt: string; monthPer: string; year: string; yearAmt: string; yearPer: string; terms: string }
  faq: { h2: string; items: { q: string; a: string }[] }
  end: { h2: string; contact: string }
  foot: { privacy: string; terms: string; support: string; follow: string }
}

// Keep numbers with their units, and French punctuation with its word.
const NB = '\u00a0'
function tidy<T>(v: T): T {
  if (typeof v === 'string') {
    return v
      .replace(/(\d) (?=(g|lb|kcal|h|\$|\d{3})(?![\p{L}]))/gu, `$1${NB}`)
      .replace(/ (?=[?:!»])/g, NB)
      .replace(/« /g, `«${NB}`) as T
  }
  if (Array.isArray(v)) return v.map(tidy) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) as T
  return v
}

export const en: Copy = tidy<Copy>({
  htmlLang: 'en',
  locale: 'en-US',
  badge: '/assets/app-store-badge.svg',
  voice: '/borea/v2/coach-en.mp3',
  otherLang: { label: 'FR', name: 'Français', href: FR_URL, hreflang: 'fr-CA' },
  meta: {
    title: 'Borea: calorie and macro tracker with a coach that talks',
    description:
      'See the calories, protein, carbs and fat you have left today. Log by voice, photo or barcode, and ask a coach that has read your log. For iPhone, in English and Canadian French.',
    og: 'See the calories, protein, carbs and fat you have left, and ask a coach that has read your log.',
  },
  nav: { day: 'A day', coach: 'AI coach', plan: 'Your plan', photos: 'Progress photos', health: 'Apple Health', pricing: 'Pricing', menu: 'Page sections' },
  hero: {
    h1: 'Know what’s left.',
    p: 'Say, snap or scan what you ate. Borea shows the calories, protein, carbs and fat you have left today, and a coach that has read your log helps you spend them well.',
    coach: 'Meet the AI coach',
    jump: ['Before and after photos', 'Dinners that fit your macros', 'Apple Health, both ways'],
    note: 'Free to download. Borea Pro starts with a 7-day trial for new subscribers.',
  },
  get: 'Download Borea on the App Store',
  glass: { left: 'calories left', protein: 'Protein', carbs: 'Carbs', fat: 'Fat', of: 'of', example: 'An example day: 1,850 calories, 180 g protein, 140 g carbs, 80 g fat.' },
  day: {
    steps: [
      { time: '7:00 AM', h: 'The day starts dark', p: 'Your targets come from your body, your goal and your date. The coach has already read yesterday and written what today is for.' },
      { time: '7:40 AM', h: 'Say it', said: '“Greek yogurt with berries and granola.”', p: 'Talk the way you would to a friend. Borea works out the portions and the macros, and you can correct any of it.' },
      { time: '10:30 AM', h: 'Scan it', said: 'Protein shake, one bottle', p: 'Point the camera at the barcode. Had half? Weighed it in grams? The math is done for you.' },
      { time: '12:50 PM', h: 'Snap it', said: 'Chicken burrito bowl', p: 'One photo is enough. A second angle makes a better estimate.' },
    ],
    balance: { time: '6:10 PM', h: 'Balance all three', p: 'Hitting protein is easy. Landing protein, carbs and fat together is the hard part, so Borea finds dinners that do it. Pick one and watch the glasses.' },
    dinners: ['Salmon, small potatoes, green beans', 'Turkey chili with beans and avocado', 'Steak, sweet potato, side salad'],
    pick: 'Pick a dinner',
    evening: { time: '8:30 PM', h: 'And ends bright', p: 'Three glasses nearly full, with a little room to spare. The light moves across the glass as you eat, so one look tells you where the day stands.' },
  },
  coach: {
    h2: 'Your AI coach has read your log',
    p: 'The same light that holds your day is your coach. It answers from your meals, your weight and your plan, and draws the chart when a chart says it better.',
    can: ['Type it, say it, or send a photo of the menu or your plate', 'Hear the answer in the coach’s own voice', 'Keep asking: it remembers the conversation'],
    thinking: 'The coach is thinking',
    pick: 'Try a question',
    asks: [
      { q: 'How has my protein been?', a: 'You average 166 g, 14 short.', p: 'Workdays are close. December 25 and 26 are most of the gap.', chart: 'protein', chartTitle: 'Protein per day, Dec 15 to 28' },
      { q: 'Why does my weight jump around?', a: 'Down 5.6 lb in a month. The jumps are water.', p: 'Each bump is gone within two or three days. The line underneath keeps going down, and that’s the one to watch.', chart: 'weight', chartTitle: 'Your weight, Nov 28 to Dec 29' },
      { q: 'I went over today. Should I skip logging?', a: 'That’s fine.', p: 'One day doesn’t decide this plan. I’ll keep today out of your averages.', chart: 'none', act: 'Mark today: went over', done: 'Today is marked. It won’t count as a zero.', undo: 'Undo' },
    ],
    note: 'Example answers. The coach is AI and gives general information, not medical advice.',
    target: 'Target 180 g', protein: 'grams of protein', weight: 'pounds',
  },
  plan: {
    h2: 'A plan that tells you the truth',
    p: 'Pick a goal and a date. Borea keeps checking where you really are, and says so early, while it’s still easy to fix. Nothing in your plan changes unless you tap it.',
    pick: 'See each pace',
    paces: {
      on: { tab: 'On plan', h: 'You’re on plan', p: 'At this pace you reach 170 lb by February 16. Nothing to change.' },
      behind: { tab: 'Behind', h: 'You’re behind your plan', p: 'At this pace you reach 170 lb around March 2, not February 16.', offer: 'A later goal date', offerNote: 'March 2 instead of February 16' },
      fast: { tab: 'Too fast', h: 'You’re moving faster than planned', p: 'About 2.3 lb a week. That is fast enough to cost some muscle.', offer: 'A little more food', offerNote: '1,950 calories instead of 1,850, from tomorrow' },
    },
    coachPick: 'Coach’s pick',
    start: '184 lb on Nov 28', goal: '170 lb on Feb 16', unit: 'lb today', chart: 'Weight against the plan line',
    hear: 'Hear the coach say it', stop: 'Stop',
    quote: '“You’re a little behind, and that’s fixable. Two more weeks gets you there without cutting food.”',
  },
  photos: {
    h2: 'Then and now, lined up',
    p: 'Take a photo when you weigh in. Borea sets every one to the same size and place, so the only thing that changes is you.',
    steps: [
      { h: 'Photos never match', p: 'One is too close, one is tilted, one is off to the side. Flip through them and it’s hard to tell what really changed.' },
      { h: 'Borea finds your shoulders and hips', p: 'Then it lines up every photo on those points. This happens on your iPhone.' },
      { h: 'Now you can see it', p: 'Play the whole stretch as a clip, or drag between the first photo and the latest. Save it as a video or a GIF, with the dates and weights on it. Nothing is shared until you share it.' },
    ],
    pick: 'See the progress', clip: 'Play the clip', compare: 'Then and now', drag: 'Drag between the first and the latest photo',
    note: 'The figure is a drawing, not a customer. The dates and weights are an example. Progress photos aren’t sent to us or to the AI.',
    alt: 'Five progress photos of a drawn figure, from November 28 at 184 lb to February 16 at 170 lb. They start out crooked, line up at the shoulders and hips, and become one picture.',
  },
  health: {
    h2: 'Works with Apple Health, both ways',
    weigh: {
      h: 'Step on the scale. That’s the whole job.', again: 'Weigh in again', weight: 'Weight',
      steps: [
        { h: 'You step on', p: 'Any smart scale that saves to Apple Health works.' },
        { h: 'Apple Health gets it', p: 'Your scale’s own app sends the weight there.' },
        { h: 'Borea picks it up', p: 'By itself, with nothing to type. Your trend and your plan use the new number.' },
      ],
    },
    p: 'Borea reads what your iPhone, watch and scale already know. Flip a switch and it sends your food and water back, so Health has them too.',
    reads: 'Borea reads',
    writes: 'Borea writes',
    inRows: [{ n: 'Weight', v: '178.4 lb' }, { n: 'Steps', v: '8,214' }, { n: 'Workouts', v: '45 min' }, { n: 'Active energy', v: '540 kcal' }, { n: 'Body fat', v: '20.5%' }],
    setup: 'It can also fill in your height, age and sex when you set up.',
    hand: 'Weigh-ins you enter by hand',
    sendFood: 'Send food and water',
    outRows: [{ n: 'Calories', v: 'kcal' }, { n: 'Protein', v: 'g' }, { n: 'Carbs', v: 'g' }, { n: 'Fat', v: 'g' }, { n: 'Sodium', v: 'mg' }, { n: 'Water', v: 'fl oz' }],
    sendFat: 'Send body fat from DEXA scans',
    fat: 'Body fat',
    note: 'Both switches start off, here and in the app. Fix a meal in Borea and Health gets the fix, not a second meal. Apple asks what you want to share, and you can change your mind any time. Example numbers.',
  },
  scan: {
    h2: 'Had a DEXA scan? Use it.',
    p: 'A scale can’t tell fat from muscle. A scan can. Add yours and Borea sets your protein from your lean mass, and tracks fat and lean separately from one scan to the next.',
    label: 'Scan on Dec 19, 179.8 lb', lean: 'Lean', fat: 'Fat', bone: 'Bone',
  },
  duo: {
    h2: 'Made for iPhone Duo. At home on every iPhone.',
    p: 'Open the Duo and the conversation stays on the left while the chart takes the right. Fold it and you’re where you left off. On any other iPhone, it’s the same app in one column.',
    alt: 'Borea open on iPhone Duo: the coach’s answer about six weeks of weight on the left, the weight chart on the right.',
    todayAlt: 'The Today screen on iPhone: 932 calories left inside the orb, with protein, carbs, fat, water and steps around it.',
    monthAlt: 'The month screen on iPhone: every day of December as a small glass, green when it landed on target.',
  },
  more: {
    h2: 'Also in Borea',
    items: [
      { h: 'Water and steps', p: 'Beside your calories on Today. One tap logs your usual glass.' },
      { h: 'Sodium', p: 'Counted with every meal, so a salty dinner explains tomorrow’s weigh-in.' },
      { h: 'Your month', p: 'Every day as one small glass, so a good stretch is easy to see.' },
      { h: 'Recipes', p: 'Save what you cook once, then log it with a tap.' },
      { h: 'Widgets and Apple Watch', p: 'What’s left, without opening the app.' },
      { h: 'Canadian French', p: 'The whole iPhone app, with déjeuner, dîner and souper where they belong.' },
    ],
  },
  privacy: {
    h2: 'What leaves your phone, in plain words',
    p: [
      'There’s no account. Your log, photos and scans are kept on your iPhone and in your own iCloud, not on our servers.',
      'To work out a meal or coach you, Borea sends what you logged to Anthropic’s Claude, along with your weight, steps, workouts and body scans when the coach needs them. Some of those come from Apple Health. ElevenLabs gets the coach’s words, to speak them.',
      'You can turn AI off in Settings, and then nothing goes to either of them.',
      'None of it is sold, used for ads or used to train AI.',
    ],
    cta: 'Read the privacy policy',
  },
  pricing: {
    h2: 'One price, everything in it',
    p: 'The coach, the plan, the widgets and whatever comes next. No credits and no locked features.',
    month: 'Monthly', monthAmt: '$7.99', monthPer: 'a month',
    year: 'Yearly', yearAmt: '$59.99', yearPer: 'a year, about $5 a month',
    terms: 'Prices are for the United States; the App Store shows yours. New subscribers get 7 days free. It renews until you cancel, which you can do any time in your App Store settings.',
  },
  faq: {
    h2: 'Questions',
    items: [
      { q: 'How is Borea different from other calorie trackers?', a: 'Most of them tell you what you ate. Borea starts from what’s left: how many calories, and how much protein, carbs and fat. Then it helps you use them, with dinners that fit and a coach that answers from your own log.' },
      { q: 'How accurate are the photo and voice estimates?', a: 'They’re estimates, and you can edit every one. For the closest numbers, scan the barcode or weigh the portion.' },
      { q: 'Do I need a DEXA scan?', a: 'No. Without one, Borea works from your height, weight, age and activity. With one, it can use your real lean mass.' },
      { q: 'What happens if I miss a day?', a: 'Mark it as not recorded. Borea leaves it out of your averages instead of counting it as zero.' },
      { q: 'Which phones does it run on?', a: 'iPhone with iOS 26 or later, including iPhone Duo. It’s in the App Store in the United States and Canada.' },
      { q: 'Is it medical advice?', a: 'No. Borea gives general nutrition information. If you’re pregnant, have a medical condition or have had an eating disorder, talk to a professional before you follow a calorie target.' },
    ],
  },
  end: { h2: 'See what’s left today.', contact: 'Write to us' },
  foot: { privacy: 'Privacy', terms: 'Terms', support: 'Support', follow: 'Follow Borea' },
})

export const fr: Copy = tidy<Copy>({
  htmlLang: 'fr-CA',
  locale: 'fr-CA',
  badge: '/assets/app-store-badge-fr.svg',
  voice: '/borea/v2/coach-fr.mp3',
  otherLang: { label: 'EN', name: 'English', href: EN_URL, hreflang: 'en' },
  meta: {
    title: 'Borea : suivi des calories et des macros, avec un coach qui parle',
    description:
      'Voyez les calories, les protéines, les glucides et les lipides qu’il vous reste aujourd’hui. Notez vos repas à la voix, en photo ou par code-barres, et parlez à un coach qui a lu votre journal. Pour iPhone, en français canadien et en anglais.',
    og: 'Voyez les calories, les protéines, les glucides et les lipides qu’il vous reste, et parlez à un coach qui a lu votre journal.',
  },
  nav: { day: 'Une journée', coach: 'Coach IA', plan: 'Votre plan', photos: 'Photos de progrès', health: 'Apple Santé', pricing: 'Tarifs', menu: 'Sections de la page' },
  hero: {
    h1: 'Sachez ce qu’il vous reste.',
    p: 'Dites, photographiez ou scannez ce que vous avez mangé. Borea montre les calories, les protéines, les glucides et les lipides qu’il vous reste aujourd’hui, et un coach qui a lu votre journal vous aide à bien les utiliser.',
    coach: 'Rencontrez le coach IA',
    jump: ['Photos avant et après', 'Des soupers qui respectent vos macros', 'Apple Santé, dans les deux sens'],
    note: 'Téléchargement gratuit. Borea Pro commence par un essai de 7 jours pour les nouveaux abonnés.',
  },
  get: 'Télécharger Borea dans l’App Store',
  glass: { left: 'calories restantes', protein: 'Protéines', carbs: 'Glucides', fat: 'Lipides', of: 'sur', example: 'Une journée d’exemple : 1 850 calories, 180 g de protéines, 140 g de glucides, 80 g de lipides.' },
  day: {
    steps: [
      { time: '7 h', h: 'La journée commence dans le noir', p: 'Vos cibles viennent de votre corps, de votre objectif et de votre date. Le coach a déjà lu la journée d’hier et écrit à quoi sert celle-ci.' },
      { time: '7 h 40', h: 'Dites-le', said: '« Yogourt grec avec petits fruits et granola. »', p: 'Parlez comme à un ami. Borea calcule les portions et les macros, et vous pouvez tout corriger.' },
      { time: '10 h 30', h: 'Scannez-le', said: 'Boisson protéinée, une bouteille', p: 'Visez le code-barres. Vous en avez pris la moitié ? Vous l’avez pesée en grammes ? Le calcul est fait pour vous.' },
      { time: '12 h 50', h: 'Photographiez-le', said: 'Bol burrito au poulet', p: 'Une seule photo suffit. Un deuxième angle donne une meilleure estimation.' },
    ],
    balance: { time: '18 h 10', h: 'Équilibrez les trois', p: 'Atteindre ses protéines, c’est facile. Atteindre protéines, glucides et lipides en même temps, c’est plus dur. Borea trouve des soupers qui y arrivent. Choisissez-en un et regardez les verres.' },
    dinners: ['Saumon, petites pommes de terre, haricots verts', 'Chili à la dinde, haricots et avocat', 'Steak, patate douce, petite salade'],
    pick: 'Choisissez un souper',
    evening: { time: '20 h 30', h: 'Et finit dans la lumière', p: 'Trois verres presque pleins, avec un peu de marge. La lumière avance dans le verre à mesure que vous mangez : un coup d’œil suffit pour savoir où en est la journée.' },
  },
  coach: {
    h2: 'Votre coach IA a lu votre journal',
    p: 'La lumière qui contient votre journée est aussi votre coach. Il répond à partir de vos repas, de votre poids et de votre plan, et trace un graphique quand c’est plus clair.',
    can: ['Écrivez, parlez, ou envoyez une photo du menu ou de votre assiette', 'Écoutez la réponse avec la voix du coach', 'Continuez la discussion : il se souvient de ce qui a été dit'],
    thinking: 'Le coach réfléchit',
    pick: 'Essayez une question',
    asks: [
      { q: 'Comment vont mes protéines ?', a: 'Vous faites 166 g en moyenne, il en manque 14.', p: 'Les jours de semaine sont proches de la cible. Les 25 et 26 décembre expliquent presque tout l’écart.', chart: 'protein', chartTitle: 'Protéines par jour, du 15 au 28 décembre' },
      { q: 'Pourquoi mon poids monte et descend ?', a: '5,6 lb de moins en un mois. Les bonds, c’est de l’eau.', p: 'Chaque bosse disparaît en deux ou trois jours. La ligne en dessous continue de descendre, et c’est elle qu’il faut regarder.', chart: 'weight', chartTitle: 'Votre poids, du 28 novembre au 29 décembre' },
      { q: 'J’ai dépassé aujourd’hui. Je laisse tomber ?', a: 'C’est correct.', p: 'Une journée ne décide pas de ce plan. Je garde celle-ci hors de vos moyennes.', chart: 'none', act: 'Marquer la journée : dépassée', done: 'La journée est marquée. Elle ne comptera pas comme un zéro.', undo: 'Annuler' },
    ],
    note: 'Réponses d’exemple. Le coach est une IA et donne de l’information générale, pas un avis médical.',
    target: 'Cible 180 g', protein: 'grammes de protéines', weight: 'livres',
  },
  plan: {
    h2: 'Un plan qui vous dit la vérité',
    p: 'Choisissez un objectif et une date. Borea vérifie où vous en êtes vraiment et vous le dit tôt, pendant que c’est encore facile à corriger. Rien ne change dans votre plan sans que vous le touchiez.',
    pick: 'Voir chaque rythme',
    paces: {
      on: { tab: 'Dans les temps', h: 'Vous suivez votre plan', p: 'À ce rythme, vous atteignez 170 lb d’ici le 16 février. Rien à changer.' },
      behind: { tab: 'En retard', h: 'Vous êtes en retard sur votre plan', p: 'À ce rythme, vous atteignez 170 lb vers le 2 mars, pas le 16 février.', offer: 'Une date plus tardive', offerNote: 'Le 2 mars au lieu du 16 février' },
      fast: { tab: 'Trop vite', h: 'Vous avancez plus vite que prévu', p: 'Environ 2,3 lb par semaine. C’est assez rapide pour coûter du muscle.', offer: 'Un peu plus de nourriture', offerNote: '1 950 calories au lieu de 1 850, dès demain' },
    },
    coachPick: 'Le choix du coach',
    start: '184 lb le 28 nov.', goal: '170 lb le 16 févr.', unit: 'lb aujourd’hui', chart: 'Le poids comparé à la ligne du plan',
    hear: 'Écouter le coach', stop: 'Arrêter',
    quote: '« Vous êtes un peu en retard, mais ça se rattrape. Deux semaines de plus suffisent. »',
  },
  photos: {
    h2: 'Avant et maintenant, bien alignés',
    p: 'Prenez une photo quand vous vous pesez. Borea met chacune à la même taille et à la même place : la seule chose qui change, c’est vous.',
    steps: [
      { h: 'Les photos ne concordent jamais', p: 'L’une est trop proche, l’autre penchée, la troisième décalée. En les faisant défiler, difficile de voir ce qui a vraiment changé.' },
      { h: 'Borea trouve vos épaules et vos hanches', p: 'Puis elle aligne chaque photo sur ces points. Tout se passe sur votre iPhone.' },
      { h: 'Maintenant, ça se voit', p: 'Regardez toute la période en clip, ou glissez entre la première photo et la plus récente. Enregistrez le tout en vidéo ou en GIF, avec les dates et les poids. Rien n’est partagé tant que vous ne le partagez pas.' },
    ],
    pick: 'Voir les progrès', clip: 'Lire le clip', compare: 'Avant et maintenant', drag: 'Glisser entre la première photo et la plus récente',
    note: 'La silhouette est un dessin, pas un client. Les dates et les poids sont un exemple. Les photos de progrès ne sont envoyées ni à nous ni à l’IA.',
    alt: 'Cinq photos de progrès d’une silhouette dessinée, du 28 novembre à 184 lb au 16 février à 170 lb. D’abord de travers, elles s’alignent aux épaules et aux hanches, puis deviennent une seule image.',
  },
  health: {
    h2: 'Avec Apple Santé, dans les deux sens',
    weigh: {
      h: 'Montez sur la balance. C’est tout.', again: 'Se peser de nouveau', weight: 'Poids',
      steps: [
        { h: 'Vous montez dessus', p: 'Toute balance connectée qui enregistre dans Apple Santé convient.' },
        { h: 'Apple Santé le reçoit', p: 'L’appli de votre balance y envoie le poids.' },
        { h: 'Borea le récupère', p: 'Toute seule, sans rien à taper. Votre tendance et votre plan utilisent le nouveau chiffre.' },
      ],
    },
    p: 'Borea lit ce que votre iPhone, votre montre et votre balance savent déjà. Activez un interrupteur et elle renvoie vos repas et votre eau, pour que Santé les ait aussi.',
    reads: 'Borea lit',
    writes: 'Borea écrit',
    inRows: [{ n: 'Poids', v: '178,4 lb' }, { n: 'Pas', v: '8 214' }, { n: 'Entraînements', v: '45 min' }, { n: 'Énergie active', v: '540 kcal' }, { n: 'Masse grasse', v: '20,5 %' }],
    setup: 'Elle peut aussi remplir votre taille, votre âge et votre sexe à la configuration.',
    hand: 'Les pesées que vous entrez',
    sendFood: 'Envoyer les repas et l’eau',
    outRows: [{ n: 'Calories', v: 'kcal' }, { n: 'Protéines', v: 'g' }, { n: 'Glucides', v: 'g' }, { n: 'Lipides', v: 'g' }, { n: 'Sodium', v: 'mg' }, { n: 'Eau', v: 'oz liq.' }],
    sendFat: 'Envoyer la masse grasse des scans DEXA',
    fat: 'Masse grasse',
    note: 'Les deux interrupteurs sont fermés au départ, ici comme dans l’appli. Corrigez un repas dans Borea et Santé reçoit la correction, pas un deuxième repas. Apple vous demande ce que vous voulez partager, et vous pouvez changer d’avis en tout temps. Chiffres d’exemple.',
  },
  scan: {
    h2: 'Vous avez un scan DEXA ? Utilisez-le.',
    p: 'Une balance ne distingue pas le gras du muscle. Un scan, oui. Ajoutez le vôtre : Borea règle vos protéines selon votre masse maigre et suit le gras et la masse maigre séparément, d’un scan à l’autre.',
    label: 'Scan du 19 décembre, 179,8 lb', lean: 'Maigre', fat: 'Gras', bone: 'Os',
  },
  duo: {
    h2: 'Pensée pour l’iPhone Duo. Chez elle sur tous les iPhone.',
    p: 'Ouvrez le Duo : la conversation reste à gauche, le graphique prend la droite. Repliez-le et vous reprenez où vous étiez. Sur les autres iPhone, c’est la même appli en une colonne.',
    alt: 'Borea ouverte sur l’iPhone Duo, en anglais : la réponse du coach sur six semaines de poids à gauche, le graphique à droite.',
    todayAlt: 'L’écran Aujourd’hui sur iPhone : 932 calories restantes dans l’orbe, avec les protéines, les glucides, les lipides, l’eau et les pas autour.',
    monthAlt: 'L’écran du mois sur iPhone : chaque jour de décembre en petit verre, vert quand la cible est atteinte.',
  },
  more: {
    h2: 'Aussi dans Borea',
    items: [
      { h: 'Eau et pas', p: 'À côté de vos calories, sur Aujourd’hui. Une touche note votre verre habituel.' },
      { h: 'Sodium', p: 'Compté à chaque repas, pour qu’un souper salé explique la pesée du lendemain.' },
      { h: 'Votre mois', p: 'Chaque jour en petit verre, pour voir d’un coup d’œil une bonne série.' },
      { h: 'Recettes', p: 'Enregistrez une fois ce que vous cuisinez, puis notez-le d’une touche.' },
      { h: 'Widgets et Apple Watch', p: 'Ce qu’il vous reste, sans ouvrir l’appli. L’appli de la montre est en anglais.' },
      { h: 'Français canadien', p: 'Toute l’appli iPhone, avec déjeuner, dîner et souper à la bonne place.' },
    ],
  },
  privacy: {
    h2: 'Ce qui quitte votre téléphone, en mots simples',
    p: [
      'Il n’y a pas de compte. Votre journal, vos photos et vos scans restent sur votre iPhone et dans votre propre iCloud, pas sur nos serveurs.',
      'Pour calculer un repas ou vous conseiller, Borea envoie ce que vous avez noté à Claude, d’Anthropic, avec votre poids, vos pas, vos entraînements et vos scans quand le coach en a besoin. Certaines de ces données viennent d’Apple Santé. ElevenLabs reçoit les mots du coach, pour les dire à voix haute.',
      'Vous pouvez désactiver l’IA dans les réglages : plus rien n’est alors envoyé ni à l’un ni à l’autre.',
      'Rien n’est vendu, utilisé pour la publicité ou utilisé pour entraîner une IA.',
    ],
    cta: 'Lire la politique de confidentialité (en anglais)',
  },
  pricing: {
    h2: 'Un seul prix, tout est inclus',
    p: 'Le coach, le plan, les widgets et la suite. Pas de crédits, pas de fonctions verrouillées.',
    month: 'Mensuel', monthAmt: '7,99 $', monthPer: 'par mois',
    year: 'Annuel', yearAmt: '59,99 $', yearPer: 'par année, environ 5 $ par mois',
    terms: 'Prix aux États-Unis; l’App Store affiche le vôtre. Les nouveaux abonnés ont 7 jours gratuits. L’abonnement se renouvelle jusqu’à ce que vous l’annuliez, en tout temps, dans vos réglages de l’App Store.',
  },
  faq: {
    h2: 'Questions',
    items: [
      { q: 'En quoi Borea est-elle différente des autres applis de calories ?', a: 'La plupart vous disent ce que vous avez mangé. Borea part de ce qu’il vous reste : combien de calories, de protéines, de glucides et de lipides. Puis elle vous aide à les utiliser, avec des soupers qui conviennent et un coach qui répond à partir de votre propre journal.' },
      { q: 'Les estimations par photo et par voix sont-elles précises ?', a: 'Ce sont des estimations, et vous pouvez toutes les modifier. Pour les chiffres les plus justes, scannez le code-barres ou pesez la portion.' },
      { q: 'Est-ce qu’il me faut un scan DEXA ?', a: 'Non. Sans scan, Borea se base sur votre taille, votre poids, votre âge et votre activité. Avec un scan, elle peut utiliser votre vraie masse maigre.' },
      { q: 'Que se passe-t-il si je manque une journée ?', a: 'Marquez-la comme non notée. Borea la laisse hors de vos moyennes au lieu de la compter comme un zéro.' },
      { q: 'Sur quels téléphones fonctionne-t-elle ?', a: 'Les iPhone avec iOS 26 ou plus récent, y compris l’iPhone Duo. Elle est offerte dans l’App Store au Canada et aux États-Unis.' },
      { q: 'Est-ce un avis médical ?', a: 'Non. Borea donne de l’information générale sur la nutrition. Si vous êtes enceinte, avez un problème de santé ou avez déjà eu un trouble alimentaire, parlez à un professionnel avant de suivre une cible de calories.' },
    ],
  },
  end: { h2: 'Voyez ce qu’il vous reste aujourd’hui.', contact: 'Écrivez-nous' },
  foot: { privacy: 'Confidentialité', terms: 'Conditions', support: 'Soutien', follow: 'Suivre Borea' },
})
