export const BRAND = {
  nameEn: 'PK Photography',
  nameBn: 'পিকে ফটোগ্রাফি',
  heroSubtitle: 'WEDDING PHOTOGRAPHY & CINEMATOGRAPHY - BANGLADESH',
  heroHeadline: 'Others Capture Images, We Capture Emotions',
  ctaLabel: 'Book Your date — 01617-666229',
  foundedYear: '2016',
  city: 'Sreemangal, Bangladesh',
  officeAddress:
    'College Road, 3rd Floor — opposite Sreemangal Thana Masjid, Sreemangal, Moulvibazar 3210, Bangladesh',
  phoneDisplay: '01617-666229',
  phoneHref: 'tel:01617666229',
  email: 'pkphotography666229@gmail.com',
  copyright: 'COPYRIGHT © 2026 PK PHOTOGRAPHY',
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=College+Road+Sreemangal+Thana+Masjid+Sreemangal+Moulvibazar+3210+Bangladesh',
  socials: {
    facebook: 'https://www.facebook.com',
    instagram: 'https://www.instagram.com',
    youtube: 'https://www.youtube.com',
  },
} as const;

export const MEDIA = {
  heroBride: '/src/assets/images/hero_royal_bride_1797575270828.jpg',
  heroMandap: '/src/assets/images/hero_couple_mandap_1797575275356.jpg',
  heroHolud: '/src/assets/images/hero_gaye_holud_1797575275348.jpg',
  sreemangalTea: '/src/assets/images/story_sreemangal_tea_1797575275648.jpg',
  portraitCouple: '/src/assets/images/story_portrait_couple_1797575276804.jpg',
  outdoorForest: '/src/assets/images/story_outdoor_forest_1797575275641.jpg',
} as const;

export interface HeroSlide {
  id: number;
  image: string;
  alt: string;
  caption: string;
  objectPosition?: string;
}

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 1,
    image: MEDIA.heroBride,
    alt: 'Bengali royal bride in crimson and gold Banarasi silk saree under candlelight',
    caption: 'Bridal Editorial · Sreemangal',
    objectPosition: 'center 25%',
  },
  {
    id: 2,
    image: MEDIA.heroMandap,
    alt: 'Bangladeshi wedding couple beneath jasmine floral chandelier arch at night',
    caption: 'Grand Reception · Sylhet',
    objectPosition: 'center 30%',
  },
  {
    id: 3,
    image: MEDIA.heroHolud,
    alt: 'Joyful Bengali Gaye Holud celebration framed by marigold garlands',
    caption: 'Gaye Holud · Moulvibazar',
    objectPosition: 'center 35%',
  },
  {
    id: 4,
    image: MEDIA.sreemangalTea,
    alt: 'Pre-wedding couple walking along misty emerald tea gardens of Sreemangal at dawn',
    caption: 'Pre-Wedding Outdoor · Tea Valley',
    objectPosition: 'center 40%',
  },
  {
    id: 5,
    image: MEDIA.outdoorForest,
    alt: 'Post-wedding couple bathed in golden sunbeams inside Lawachara tropical rainforest',
    caption: 'Post-Wedding Cinema · Lawachara',
    objectPosition: 'center 35%',
  },
];

export interface StoryItem {
  id: number;
  slug: string;
  title: string;
  coupleNames: string;
  location: string;
  eventType: string;
  eventDate: string;
  coverImage: string;
  excerpt: string;
  storyBody: string;
  gallery: string[];
  isFeatured: boolean;
}

export interface PackageItem {
  id: number;
  slug: string;
  category: string;
  subCategory: string;
  title: string;
  subtitle: string;
  priceDisplay: string;
  priceNumeric: number;
  teamSummary: string;
  duration: string;
  highlights: string[];
  deliverables: string[];
  isFeatured: boolean;
}

export interface FounderProfile {
  name: string;
  role: string;
  initials: string;
  since: string;
  bio: string;
  specialty: string;
}

export const FOUNDERS: FounderProfile[] = [
  {
    name: 'Bijoy Pk Joy',
    role: 'Co-Founder & Lead Photographer',
    initials: 'BJ',
    since: 'Co-Founder · Est. 2016',
    specialty: 'Documentary Bridal Portraiture & Editorial Direction',
    bio: 'Rooted in Sreemangal since founding PK Photography in 2016, Bijoy leads visual storytelling with an unhurried documentary eye—finding fleeting glances, quiet family rituals, and timeless heirloom compositions.',
  },
  {
    name: 'Bikash Pk Hridam',
    role: 'Director & Head of Cinematography',
    initials: 'BH',
    since: 'Director · Visual Cinema',
    specialty: 'Wedding Cinematography, Color Grading & Sound Narrative',
    bio: 'Bikash shapes the cinematic language of PK Photography, blending atmospheric lighting, natural soundscapes, and lyrical editing so every wedding film feels like an intimate Bengali feature.',
  },
];

export interface TeamMember {
  name: string;
  role: string;
  initials: string;
  focus: string;
}

export const TEAM_MEMBERS: TeamMember[] = [
  {
    name: 'Tanvir Ahmed',
    role: 'Senior Photographer',
    initials: 'TA',
    focus: 'Candid Rituals & Reception Lighting',
  },
  {
    name: 'Souvik Deb',
    role: 'Lead Cinematographer',
    initials: 'SD',
    focus: '4K Gimbal Cinema & Aerial Drone',
  },
  {
    name: 'Nusrat Jahan',
    role: 'Associate Photographer',
    initials: 'NJ',
    focus: 'Bridal Getting-Ready & Fine-Art Portraits',
  },
  {
    name: 'Rashedul Islam',
    role: 'Senior Film Editor',
    initials: 'RI',
    focus: 'Teasers, Trailers & Color Grading',
  },
  {
    name: 'Pranto Roy',
    role: 'Photo Retouching Artist',
    initials: 'PR',
    focus: 'Editorial Color & Luxury Album Design',
  },
  {
    name: 'Sajjad Hossain',
    role: 'Production Coordinator',
    initials: 'SH',
    focus: 'Venue Logistics & Client Experience',
  },
];

export type PortfolioMediaType = 'Photographs' | 'Films';
export type PortfolioSubCategory =
  | 'Indoor Events'
  | 'Outdoor Events'
  | 'Pre & Post Wedding Outdoor';

export interface PortfolioWork {
  id: string;
  title: string;
  couple: string;
  mediaType: PortfolioMediaType;
  subCategory: PortfolioSubCategory;
  location: string;
  year: string;
  durationOrSpec: string;
  image: string;
  description: string;
}

export const PORTFOLIO_WORKS: PortfolioWork[] = [
  {
    id: 'work-1',
    title: 'Candlelit Banarasi Portrait',
    couple: 'Purnima',
    mediaType: 'Photographs',
    subCategory: 'Indoor Events',
    location: 'Sreemangal',
    year: '2025',
    durationOrSpec: '50mm · f/1.4 · Editorial Still',
    image: MEDIA.heroBride,
    description: 'Intimate bridal portraiture bathed in warm ambient candlelight before the main ceremony.',
  },
  {
    id: 'work-2',
    title: 'Jasmine Chandelier Reception',
    couple: 'Gitesh & Purnima',
    mediaType: 'Photographs',
    subCategory: 'Indoor Events',
    location: 'Grand Sultan Resort',
    year: '2025',
    durationOrSpec: '35mm · f/1.8 · Reception',
    image: MEDIA.heroMandap,
    description: 'Evening reception portrait framed beneath cascading jasmine garlands and amber lights.',
  },
  {
    id: 'work-3',
    title: 'Velvet Twilight Vows',
    couple: 'Amio Wedding',
    mediaType: 'Photographs',
    subCategory: 'Indoor Events',
    location: 'Sylhet City',
    year: '2026',
    durationOrSpec: '85mm · f/1.4 · Fine-Art Portrait',
    image: MEDIA.portraitCouple,
    description: 'Fine-art close-up capturing intricate bridal mehendi and quiet emotional stillness.',
  },
  {
    id: 'work-4',
    title: 'Marigold Twilight Gaye Holud',
    couple: 'Plabon Wedding',
    mediaType: 'Photographs',
    subCategory: 'Outdoor Events',
    location: 'Moulvibazar Courtyard',
    year: '2026',
    durationOrSpec: '35mm · f/2.0 · Open-Air Courtyard',
    image: MEDIA.heroHolud,
    description: 'Unscripted laughter surrounded by cascading marigolds and evening string lights.',
  },
  {
    id: 'work-5',
    title: 'Emerald Tea Hills at Dawn',
    couple: 'Shawon & Jui',
    mediaType: 'Photographs',
    subCategory: 'Pre & Post Wedding Outdoor',
    location: 'Finlay Tea Estate, Sreemangal',
    year: '2026',
    durationOrSpec: '50mm · Golden Hour Sunrise',
    image: MEDIA.sreemangalTea,
    description: 'Morning mist drifting across Sreemangal tea hills during a sunrise pre-wedding story.',
  },
  {
    id: 'work-6',
    title: 'Sunbeams in Lawachara',
    couple: 'Pritom & Mukta',
    mediaType: 'Photographs',
    subCategory: 'Pre & Post Wedding Outdoor',
    location: 'Lawachara Sanctuary, Sylhet',
    year: '2026',
    durationOrSpec: '35mm · Natural Canopy Light',
    image: MEDIA.outdoorForest,
    description: 'Dramatic afternoon sunbeams illuminating crimson silk along the tropical rainforest trail.',
  },
  {
    id: 'film-1',
    title: 'Gitesh & Purnima — Official Wedding Trailer',
    couple: 'Gitesh & Purnima',
    mediaType: 'Films',
    subCategory: 'Indoor Events',
    location: 'Grand Sultan Resort, Sreemangal',
    year: '2025',
    durationOrSpec: '4K Cinema · 04:32 Highlight',
    image: MEDIA.heroMandap,
    description: 'Multi-camera 4K reception highlight film featuring live ambient audio and lyrical orchestral scoring.',
  },
  {
    id: 'film-2',
    title: 'Purnima — Bridal Monograph Film',
    couple: 'Purnima',
    mediaType: 'Films',
    subCategory: 'Indoor Events',
    location: 'Sreemangal',
    year: '2025',
    durationOrSpec: '4K Cinema · 03:18 Story',
    image: MEDIA.heroBride,
    description: 'Slow-motion candlelit bridal film celebrating heritage attire, family blessings, and quiet grace.',
  },
  {
    id: 'film-3',
    title: 'Plabon — Rhythms of Gaye Holud',
    couple: 'Plabon Wedding',
    mediaType: 'Films',
    subCategory: 'Outdoor Events',
    location: 'Moulvibazar',
    year: '2026',
    durationOrSpec: '4K Gimbal · 03:54 Highlight',
    image: MEDIA.heroHolud,
    description: 'Vibrant outdoor Holud film capturing folk music, family dances, and marigold celebrations.',
  },
  {
    id: 'film-4',
    title: 'Shawon & Jui — Mist Over Sreemangal',
    couple: 'Shawon & Jui',
    mediaType: 'Films',
    subCategory: 'Pre & Post Wedding Outdoor',
    location: 'Sreemangal Tea Valley',
    year: '2026',
    durationOrSpec: '4K Aerial + Gimbal · 02:48 Promo',
    image: MEDIA.sreemangalTea,
    description: 'Atmospheric dawn couple film gliding over misty Sreemangal tea hills with drone cinema.',
  },
  {
    id: 'film-5',
    title: 'Pritom & Mukta — Forest Sanctuary Cinema',
    couple: 'Pritom & Mukta',
    mediaType: 'Films',
    subCategory: 'Pre & Post Wedding Outdoor',
    location: 'Lawachara, Sylhet',
    year: '2026',
    durationOrSpec: '4K Cinema · 03:10 Post-Wedding',
    image: MEDIA.outdoorForest,
    description: 'Editorial post-wedding film painted with natural forest sunbeams and rich emerald tones.',
  },
];

export interface FaqItem {
  question: string;
  answer: string;
}

export const WHY_US_FAQS: FaqItem[] = [
  {
    question: 'How do we book PK Photography for our wedding or event?',
    answer:
      'You can submit your preferred dates and event details through our Book Us page or call us directly at 01617-666229. Once we verify team availability for your dates, we schedule a brief consultation at our Sreemangal office or over phone/video to finalize your package and lock your calendar.',
  },
  {
    question: 'What is the advance payment policy to confirm a date?',
    answer:
      'To reserve your event dates exclusively with our creative team, a 40% booking advance is required at confirmation. Another 40% is payable on the first day of event coverage, and the remaining 20% is settled upon final photo, film, and album delivery. Advance payments are non-refundable once dates are blocked, though date rescheduling is accommodated subject to team availability.',
  },
  {
    question: 'What is your photo, film, and album delivery timeline?',
    answer:
      'We share a curated sneak-peek set of 15–25 signature edited photographs within 7 days of your event. Full edited high-resolution photo galleries are delivered within 3–4 weeks. Cinematic wedding trailers, full documentary films, and custom handcrafted photo albums are delivered within 6–8 weeks depending on the season.',
  },
  {
    question: 'How do copyright and client privacy work?',
    answer:
      'PK Photography retains artistic copyright for portfolio curation, while clients receive full personal printing and sharing rights for all delivered photographs and films. If your family prefers strict privacy or wishes to keep certain rituals off social media, simply let us know during booking—we honor 100% private non-publication agreements at no extra charge.',
  },
  {
    question: 'What happens if there is rain or unexpected weather during an outdoor shoot?',
    answer:
      'Sreemangal and Sylhet are famous for dramatic skies and sudden rain showers. If heavy weather prevents safe shooting during a Pre or Post Wedding Outdoor session, we reschedule the session to the next mutually convenient morning or golden-hour slot at no rescheduling fee. For outdoor wedding venues, our gear is weather-sealed and our team adapts seamlessly with covered portrait setups.',
  },
  {
    question: 'Do you travel outside Sreemangal and Sylhet for destination weddings?',
    answer:
      'Yes. While our studio headquarters is in Sreemangal, Moulvibazar, we regularly cover weddings across Sylhet, Dhaka, Chattogram, Cox’s Bazar, and nationwide across Bangladesh. For events outside Sreemangal town, modest travel and accommodation logistics are discussed transparently in advance.',
  },
];
