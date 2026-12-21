export const BRAND = {
  nameEn: 'PK Photography',
  nameBn: 'পিকে ফটোগ্রাফি',
  heroSubtitle: 'Wedding Photography & Cinematography - Bangladesh',
  heroHeadline: 'Others Capture Images, We Capture Emotions',
  ctaLabel: 'Book Your date — 01617-666229',
  foundedYear: '2016',
  city: 'Sreemangal, Bangladesh',
  officeAddress:
    'College Road, 3rd Floor — opposite Sreemangal Thana Masjid, Sreemangal, Moulvibazar 3210, Bangladesh',
  phoneDisplay: '01617-666229',
  phoneHref: 'tel:+8801617666229',
  phoneDirectHref: 'tel:01617666229',
  email: 'pkphotography666229@gmail.com',
  copyright: 'Copyright © 2026 PK Photography',
  mapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=24.30813,91.73466',
  socials: {
    facebook: 'https://www.facebook.com/pkphotography2016/',
    instagram: 'https://www.instagram.com/pkphotographybd/',
    whatsapp: 'https://wa.me/8801617666229',
    youtube: 'https://www.youtube.com/@pkphotography-qg1mp',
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
    alt: 'Bride in a red and white saree with gold jewellery. Photograph by the PK Photography team',
    caption: 'Bridal Editorial · Sreemangal',
    objectPosition: 'center 25%',
  },
  {
    id: 2,
    image: MEDIA.heroMandap,
    alt: 'Couple holding hands under wedding lights. Photograph by the PK Photography team',
    caption: 'Grand Reception · Sylhet',
    objectPosition: 'center 30%',
  },
  {
    id: 3,
    image: MEDIA.heroHolud,
    alt: 'Joyful Bengali Gaye Holud celebration framed by marigold garlands. Photograph by the PK Photography team',
    caption: 'Gaye Holud · Moulvibazar',
    objectPosition: 'center 28%',
  },
  {
    id: 4,
    image: MEDIA.sreemangalTea,
    alt: 'Pre-wedding couple walking through misty emerald tea gardens in Sreemangal. Photograph by the PK Photography team',
    caption: 'Pre-Wedding Outdoor · Tea Valley',
    objectPosition: 'center 40%',
  },
  {
    id: 5,
    image: MEDIA.outdoorForest,
    alt: 'Couple in a forest with the bride red veil flying in the wind. Photograph by the PK Photography team',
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

export interface FeaturedSubAlbumSpec {
  id: string;
  name: string;
  cover: string;
  coverPos?: string;
  coverAlt: string;
  photos: Array<{ src: string; alt: string }>;
}

export interface FeaturedStorySpec {
  id: string;
  bn: string;
  en: string;
  couple: string;
  cat: string;
  album: boolean;
  group?: boolean;
  cover: string;
  coverPos?: string;
  coverAlt: string;
  photos: Array<{ src: string; alt: string }>;
  subAlbums?: FeaturedSubAlbumSpec[];
}

export const FEATURED_STORIES_SPEC: FeaturedStorySpec[] = [
  {
    id: 'purnima-full-story',
    bn: '',
    en: 'Purnima Full Story',
    couple: 'Purnima',
    cat: 'Wedding',
    album: true,
    group: true,
    cover: MEDIA.heroBride,
    coverPos: 'center 25%',
    coverAlt: 'Purnima Full Story — wedding and alta photography by PK Photography',
    photos: [
      { src: MEDIA.heroBride, alt: 'Purnima Full Story — Wedding Story photo 1, by PK Photography' },
      { src: MEDIA.heroMandap, alt: 'Purnima Full Story — Wedding Story photo 2, by PK Photography' },
      { src: MEDIA.portraitCouple, alt: 'Purnima Full Story — Wedding Story photo 3, by PK Photography' },
      { src: MEDIA.heroHolud, alt: 'Purnima Full Story — Wedding Story photo 4, by PK Photography' },
      { src: MEDIA.sreemangalTea, alt: 'Purnima Full Story — Wedding Story photo 5, by PK Photography' },
      { src: MEDIA.outdoorForest, alt: 'Purnima Full Story — Wedding Story photo 6, by PK Photography' },
    ],
    subAlbums: [
      {
        id: 'wedding-story',
        name: 'Wedding Story',
        cover: MEDIA.heroMandap,
        coverPos: 'center 18%',
        coverAlt: 'The couple in wedding dress with flower garlands — photographed by PK Photography',
        photos: [
          { src: MEDIA.heroMandap, alt: 'Purnima Full Story — Wedding Story photo 1, by PK Photography' },
          { src: MEDIA.heroBride, alt: 'Purnima Full Story — Wedding Story photo 2, by PK Photography' },
          { src: MEDIA.portraitCouple, alt: 'Purnima Full Story — Wedding Story photo 3, by PK Photography' },
          { src: MEDIA.heroHolud, alt: 'Purnima Full Story — Wedding Story photo 4, by PK Photography' },
          { src: MEDIA.outdoorForest, alt: 'Purnima Full Story — Wedding Story photo 5, by PK Photography' },
          { src: MEDIA.sreemangalTea, alt: 'Purnima Full Story — Wedding Story photo 6, by PK Photography' },
        ],
      },
      {
        id: 'alta',
        name: 'Alta',
        cover: MEDIA.heroHolud,
        coverPos: 'center 35%',
        coverAlt: 'Purnima Alta ceremony photographed by PK Photography',
        photos: [
          { src: MEDIA.heroHolud, alt: 'Purnima Full Story — Alta photo 1, by PK Photography' },
          { src: MEDIA.heroBride, alt: 'Purnima Full Story — Alta photo 2, by PK Photography' },
          { src: MEDIA.portraitCouple, alt: 'Purnima Full Story — Alta photo 3, by PK Photography' },
          { src: MEDIA.heroMandap, alt: 'Purnima Full Story — Alta photo 4, by PK Photography' },
        ],
      },
    ],
  },
  {
    id: 'gitesh-purnima-full-story',
    bn: '',
    en: 'Gitesh & Purnima Full Story',
    couple: 'Gitesh & Purnima',
    cat: 'Wedding',
    album: true,
    group: true,
    cover: MEDIA.heroMandap,
    coverPos: 'center 25%',
    coverAlt: 'Gitesh and Purnima in wedding dress — photographed by PK Photography',
    photos: [
      { src: MEDIA.heroMandap, alt: 'Gitesh & Purnima Full Story — photo 1, by PK Photography' },
      { src: MEDIA.outdoorForest, alt: 'Gitesh & Purnima Full Story — photo 2, by PK Photography' },
      { src: MEDIA.heroBride, alt: 'Gitesh & Purnima Full Story — photo 3, by PK Photography' },
      { src: MEDIA.sreemangalTea, alt: 'Gitesh & Purnima Full Story — photo 4, by PK Photography' },
      { src: MEDIA.portraitCouple, alt: 'Gitesh & Purnima Full Story — photo 5, by PK Photography' },
      { src: MEDIA.heroHolud, alt: 'Gitesh & Purnima Full Story — photo 6, by PK Photography' },
    ],
    subAlbums: [
      {
        id: 'gitesh-purnima',
        name: 'Gitesh purnima',
        cover: MEDIA.heroMandap,
        coverAlt: 'Gitesh and Purnima wedding ceremony portraits by PK Photography',
        photos: [
          { src: MEDIA.heroMandap, alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 1, by PK Photography' },
          { src: MEDIA.heroBride, alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 2, by PK Photography' },
          { src: MEDIA.portraitCouple, alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 3, by PK Photography' },
          { src: MEDIA.heroHolud, alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 4, by PK Photography' },
        ],
      },
      {
        id: 'outdoor',
        name: 'Outdoor',
        cover: MEDIA.sreemangalTea,
        coverAlt: 'Gitesh and Purnima outdoor couple session by PK Photography',
        photos: [
          { src: MEDIA.sreemangalTea, alt: 'Gitesh & Purnima Full Story — Outdoor photo 1, by PK Photography' },
          { src: MEDIA.outdoorForest, alt: 'Gitesh & Purnima Full Story — Outdoor photo 2, by PK Photography' },
          { src: MEDIA.portraitCouple, alt: 'Gitesh & Purnima Full Story — Outdoor photo 3, by PK Photography' },
          { src: MEDIA.heroMandap, alt: 'Gitesh & Purnima Full Story — Outdoor photo 4, by PK Photography' },
        ],
      },
    ],
  },
  {
    id: 'plabon-wedding-story',
    bn: '',
    en: 'Plabon Wedding Story',
    couple: '',
    cat: 'Wedding',
    album: true,
    group: true,
    cover: MEDIA.heroHolud,
    coverPos: 'center 18%',
    coverAlt: 'Plabon Wedding Story photographed by PK Photography',
    photos: [
      { src: MEDIA.heroHolud, alt: 'Plabon Wedding Story — photo 1, by PK Photography' },
      { src: MEDIA.heroMandap, alt: 'Plabon Wedding Story — photo 2, by PK Photography' },
      { src: MEDIA.outdoorForest, alt: 'Plabon Wedding Story — photo 3, by PK Photography' },
      { src: MEDIA.heroBride, alt: 'Plabon Wedding Story — photo 4, by PK Photography' },
      { src: MEDIA.sreemangalTea, alt: 'Plabon Wedding Story — photo 5, by PK Photography' },
      { src: MEDIA.portraitCouple, alt: 'Plabon Wedding Story — photo 6, by PK Photography' },
    ],
    subAlbums: [
      {
        id: 'wedding-all-pick',
        name: 'Wedding all Pick',
        cover: MEDIA.heroHolud,
        coverPos: 'center 22%',
        coverAlt: 'Plabon Wedding Story — Wedding all Pick by PK Photography',
        photos: [
          { src: MEDIA.heroHolud, alt: 'Plabon Wedding Story — Wedding all Pick photo 1, by PK Photography' },
          { src: MEDIA.heroMandap, alt: 'Plabon Wedding Story — Wedding all Pick photo 2, by PK Photography' },
          { src: MEDIA.heroBride, alt: 'Plabon Wedding Story — Wedding all Pick photo 3, by PK Photography' },
          { src: MEDIA.portraitCouple, alt: 'Plabon Wedding Story — Wedding all Pick photo 4, by PK Photography' },
        ],
      },
      {
        id: 'post-wedding',
        name: 'Post wedding',
        cover: MEDIA.outdoorForest,
        coverPos: 'center 40%',
        coverAlt: 'Plabon Wedding Story — Post wedding outdoor portraits by PK Photography',
        photos: [
          { src: MEDIA.outdoorForest, alt: 'Plabon Wedding Story — Post wedding photo 1, by PK Photography' },
          { src: MEDIA.sreemangalTea, alt: 'Plabon Wedding Story — Post wedding photo 2, by PK Photography' },
          { src: MEDIA.portraitCouple, alt: 'Plabon Wedding Story — Post wedding photo 3, by PK Photography' },
          { src: MEDIA.heroMandap, alt: 'Plabon Wedding Story — Post wedding photo 4, by PK Photography' },
        ],
      },
    ],
  },
  {
    id: 'shawon-jui',
    bn: '',
    en: 'Shawon & jui full story',
    couple: 'Shawon & Jui',
    cat: 'Wedding',
    album: true,
    cover: MEDIA.sreemangalTea,
    coverPos: 'center 20%',
    coverAlt: 'Shawon & jui full story — wedding and tea garden photography by PK Photography',
    photos: [
      { src: MEDIA.sreemangalTea, alt: 'Shawon & jui full story — photo 1, by PK Photography' },
      { src: MEDIA.heroBride, alt: 'Shawon & jui full story — photo 2, by PK Photography' },
      { src: MEDIA.heroMandap, alt: 'Shawon & jui full story — photo 3, by PK Photography' },
      { src: MEDIA.heroHolud, alt: 'Shawon & jui full story — photo 4, by PK Photography' },
      { src: MEDIA.portraitCouple, alt: 'Shawon & jui full story — photo 5, by PK Photography' },
      { src: MEDIA.outdoorForest, alt: 'Shawon & jui full story — photo 6, by PK Photography' },
    ],
  },
  {
    id: 'amio-wedding-story',
    bn: '',
    en: 'Amio Wedding Story',
    couple: '',
    cat: 'Wedding',
    album: true,
    group: true,
    cover: MEDIA.portraitCouple,
    coverPos: 'center 28%',
    coverAlt: 'Amio Wedding Story — wedding and reception photography by PK Photography',
    photos: [
      { src: MEDIA.portraitCouple, alt: 'Amio Wedding Story — photo 1, by PK Photography' },
      { src: MEDIA.heroBride, alt: 'Amio Wedding Story — photo 2, by PK Photography' },
      { src: MEDIA.heroMandap, alt: 'Amio Wedding Story — photo 3, by PK Photography' },
      { src: MEDIA.heroHolud, alt: 'Amio Wedding Story — photo 4, by PK Photography' },
      { src: MEDIA.outdoorForest, alt: 'Amio Wedding Story — photo 5, by PK Photography' },
      { src: MEDIA.sreemangalTea, alt: 'Amio Wedding Story — photo 6, by PK Photography' },
    ],
    subAlbums: [
      {
        id: 'wedding',
        name: 'Wedding',
        cover: MEDIA.portraitCouple,
        coverPos: 'center 32%',
        coverAlt: 'Amio Wedding Story — Wedding ceremony photographed by PK Photography',
        photos: [
          { src: MEDIA.portraitCouple, alt: 'Amio Wedding Story — Wedding photo 1, by PK Photography' },
          { src: MEDIA.heroBride, alt: 'Amio Wedding Story — Wedding photo 2, by PK Photography' },
          { src: MEDIA.heroHolud, alt: 'Amio Wedding Story — Wedding photo 3, by PK Photography' },
          { src: MEDIA.heroMandap, alt: 'Amio Wedding Story — Wedding photo 4, by PK Photography' },
        ],
      },
      {
        id: 'reciption',
        name: 'Reciption',
        cover: MEDIA.heroMandap,
        coverPos: 'center 22%',
        coverAlt: 'Amio Wedding Story — Reciption portraits by PK Photography',
        photos: [
          { src: MEDIA.heroMandap, alt: 'Amio Wedding Story — Reciption photo 1, by PK Photography' },
          { src: MEDIA.outdoorForest, alt: 'Amio Wedding Story — Reciption photo 2, by PK Photography' },
          { src: MEDIA.sreemangalTea, alt: 'Amio Wedding Story — Reciption photo 3, by PK Photography' },
          { src: MEDIA.portraitCouple, alt: 'Amio Wedding Story — Reciption photo 4, by PK Photography' },
        ],
      },
    ],
  },
  {
    id: 'pritom-mukta',
    bn: '',
    en: 'Pritom & Mukta Full Story',
    couple: 'Pritom & Mukta',
    cat: 'Wedding',
    album: true,
    cover: MEDIA.outdoorForest,
    coverPos: 'center 35%',
    coverAlt: 'Pritom & Mukta Full Story — photographed by PK Photography',
    photos: [
      { src: MEDIA.outdoorForest, alt: 'Pritom & Mukta Full Story — photo 1, by PK Photography' },
      { src: MEDIA.heroMandap, alt: 'Pritom & Mukta Full Story — photo 2, by PK Photography' },
      { src: MEDIA.heroBride, alt: 'Pritom & Mukta Full Story — photo 3, by PK Photography' },
      { src: MEDIA.portraitCouple, alt: 'Pritom & Mukta Full Story — photo 4, by PK Photography' },
      { src: MEDIA.sreemangalTea, alt: 'Pritom & Mukta Full Story — photo 5, by PK Photography' },
      { src: MEDIA.heroHolud, alt: 'Pritom & Mukta Full Story — photo 6, by PK Photography' },
    ],
  },
];

export interface PackageItem {
  id: number;
  slug: string;
  category: string;
  subCategory: string;
  title: string;
  titleBn?: string;
  subtitle: string;
  tier?: string;
  priceDisplay: string;
  priceNumeric: number;
  teamSummary: string;
  duration: string;
  coverageHours?: string;
  highlights: string[];
  deliverables: string[];
  isFeatured: boolean;
  isPopular?: boolean;
  coverImageUrl?: string;
}

export const PACKAGE_DEFAULT_DELIVERY = [
  'Edited photographs delivered as digital copies via a Google Drive link',
  'Or bring your own pendrive / hard drive and take a direct copy',
  'Wedding film delivered as a Full HD digital copy',
];

export const PACKAGE_TERMS = [
  'Your date is confirmed once the advance payment is made.',
  'All photographs and films are delivered digitally — via Google Drive or on your own pendrive.',
  'PK Photography holds the right to publish or unpublish photos and films from your event on our social media pages.',
  'Rescheduling is free of charge, subject to our schedule and availability.',
  'If a booking is cancelled, the cancellation fee applies as agreed at the time of booking.',
  'Please share any special request with us before the event day, so we can plan for it.',
];

export const PACKAGE_NO_VIDEO = [
  'Not included in this package',
  'This is a photography-only package — talk to us if you would like cinematography added',
];

export interface OfficialPackageModalMeta {
  slug: string;
  photo: string[];
  video: string[];
  delivery: string[];
}

export const OFFICIAL_PACKAGE_MODAL_META: Record<string, OfficialPackageModalMeta> = {
  'premium-luxury-diamond': {
    slug: 'premium-luxury-diamond',
    photo: [
      "4 photographers covering both the groom's side and the bride's side",
      'Photography for pre-wedding, Monglachoron, pre-shoot / colours outdoor, Gaye Holud + rituals, the wedding, Bashi Biye (Bodhuboron), Bou Bhat and post-wedding',
      '200+ printed photos with a customised album',
      '12×16 size prints — 5 copies',
      'Special edited photos included',
    ],
    video: [
      '4 cinematographers covering both sides',
      'Pre-wedding cinematography with drone coverage',
      'Cinematography for Monglachoron, Gaye Holud + rituals, the wedding, Bashi Biye, Bou Bhat and post-wedding',
      '7 trailers',
      '7 full films',
    ],
    delivery: [
      'Edited files provided on a pen drive',
      'Edited photographs delivered as digital copies via a Google Drive link',
      'Wedding films delivered as Full HD digital copies',
    ],
  },
  'premium-luxury-gold': {
    slug: 'premium-luxury-gold',
    photo: [
      "4 photographers covering both the groom's side and the bride's side",
      'Photography for pre-wedding, Monglachoron, pre-shoot / colours outdoor, Gaye Holud + rituals, the wedding, Bashi Biye (Bodhuboron) and Bou Bhat',
      '200+ printed photos with an album',
      '12×16 size prints — 5 copies',
      'Special edited photos included',
    ],
    video: [
      '2 cinematographers covering both sides',
      'Pre-wedding cinematography with drone coverage',
      'Cinematography for Monglachoron, Gaye Holud + rituals, the wedding, Bashi Biye and Bou Bhat',
      '7 trailers',
      '7 full films',
    ],
    delivery: [
      'Edited files provided on a pen drive',
      'Edited photographs delivered as digital copies via a Google Drive link',
      'Wedding films delivered as Full HD digital copies',
    ],
  },
  'premium-luxury-silver': {
    slug: 'premium-luxury-silver',
    photo: [
      "2 photographers covering both the groom's side and the bride's side",
      'Photography for pre-wedding, Monglachoron, pre-shoot / colours outdoor, Gaye Holud + rituals, the wedding, Bashi Biye (Bodhuboron) and Bou Bhat',
      '200+ printed photos with an album',
      'Special edited photos included',
    ],
    video: [
      '2 cinematographers covering both sides',
      'Pre-wedding cinematography with drone coverage',
      'Cinematography for Monglachoron, Gaye Holud + rituals, the wedding, Bashi Biye and Bou Bhat',
      '7 trailers',
      '7 full films',
    ],
    delivery: [
      'Edited files provided on a pen drive',
      'Edited photographs delivered as digital copies via a Google Drive link',
      'Wedding films delivered as Full HD digital copies',
    ],
  },
  'sonaton-luxury-diamond': {
    slug: 'sonaton-luxury-diamond',
    photo: [
      '2 photographers, led by one core photographer',
      'Photography for pre-wedding, Briddhi, Monglachoron, Gaye Holud, the wedding and Bashi Biye',
      '200+ customised edited photos',
      '5 large printed copies',
    ],
    video: [
      '2 cinematographers',
      'Pre-wedding cinematography with drone coverage',
      'Cinematography for Briddhi, Monglachoron, Gaye Holud / rituals, the wedding / rituals and Bashi Biye',
      '5 trailers',
      '4 full films',
      'Drone can be added to more events for 5,000 extra',
    ],
    delivery: [
      'Edited files provided on one pen drive',
      'Edited photographs delivered as digital copies via a Google Drive link',
      'Wedding films delivered as Full HD digital copies',
    ],
  },
  'sonaton-luxury-gold': {
    slug: 'sonaton-luxury-gold',
    photo: [
      '2 photographers, led by one core photographer',
      'Photography for pre-wedding, Monglachoron, Gaye Holud, the wedding, Bashi Biye and Bou Bhat',
      '200+ edited photos',
      '5 large printed copies',
    ],
    video: [
      '1 cinematographer',
      'Cinematography for pre-wedding, Monglachoron, Gaye Holud / rituals, the wedding / rituals, Bashi Biye and Bou Bhat',
      '5 trailers',
      '4 full films',
      'Drone can be added for 5,000 extra',
    ],
    delivery: [
      'Edited files provided on one pen drive',
      'Edited photographs delivered as digital copies via a Google Drive link',
      'Wedding films delivered as Full HD digital copies',
    ],
  },
  'sonaton-special-package': {
    slug: 'sonaton-special-package',
    photo: [
      '1 photographer',
      'Photography for Monglachoron, Gaye Holud, the wedding, Bashi Biye and the reception',
      '200+ edited photos',
      '5 large printed copies',
    ],
    video: [
      '1 cinematographer',
      'Cinematography for Monglachoron, Gaye Holud / rituals, the wedding / rituals, Bashi Biye and the reception',
      '3 trailers',
      '3 full films',
    ],
    delivery: [
      'Edited files provided on one pen drive',
      'Edited photographs delivered as digital copies via a Google Drive link',
      'Wedding films delivered as Full HD digital copies',
    ],
  },
  'muslim-luxury-diamond': {
    slug: 'muslim-luxury-diamond',
    photo: [
      'Premium photography with creative event coverage on both sides',
      'Lead by Bijoy Bikash Raju',
      'Premium photo editing',
      '1 premium photo book with 300 photos',
    ],
    video: [
      'Premium cinematography with drone coverage',
      'Creative event coverage on both sides',
      'Cinematic highlight film',
    ],
    delivery: [
      'Delivered on a 128GB pen drive',
      'Edited photographs also available as digital copies via a Google Drive link',
      'Wedding film delivered as a Full HD digital copy',
    ],
  },
  'muslim-luxury-gold': {
    slug: 'muslim-luxury-gold',
    photo: [
      'Premium photography with creative event coverage on both sides',
      'Lead by Bijoy & Raju',
      'Premium photo editing',
      '1 premium photo book with 200 photos',
    ],
    video: [
      'Premium cinematography with drone coverage',
      'Creative event coverage on both sides',
      'Cinematic highlight film',
    ],
    delivery: [
      'Delivered on a 128GB pen drive',
      'Edited photographs also available as digital copies via a Google Drive link',
      'Wedding film delivered as a Full HD digital copy',
    ],
  },
  'muslim-luxury-single-side': {
    slug: 'muslim-luxury-single-side',
    photo: [
      'Premium photography with creative event coverage (single side)',
      'Premium photo editing',
      '1 premium photo book with 100 photos',
    ],
    video: [
      'Premium cinematography with drone coverage',
      'Creative event coverage (single side)',
      'Cinematic highlight film',
    ],
    delivery: [
      'Delivered on a 64GB pen drive',
      'Edited photographs also available as digital copies via a Google Drive link',
      'Wedding film delivered as a Full HD digital copy',
    ],
  },
  'muslim-special-couple': {
    slug: 'muslim-special-couple',
    photo: [
      'Photography with event coverage on both sides',
      'Professionally edited photographs',
    ],
    video: [
      'Cinematography with event coverage on both sides',
      'Outdoor cinematic film',
    ],
    delivery: [
      'Delivered on a 128GB pen drive',
      'Edited photographs also available as digital copies via a Google Drive link',
      'Wedding film delivered as a Full HD digital copy',
    ],
  },
  'muslim-special-package': {
    slug: 'muslim-special-package',
    photo: [
      'Photography with full event coverage',
      'Professionally edited photographs',
    ],
    video: [
      'Cinematography with full event coverage',
      'Outdoor cinematic film',
    ],
    delivery: [
      'Delivered on a 64GB pen drive',
      'Edited photographs also available as digital copies via a Google Drive link',
      'Wedding film delivered as a Full HD digital copy',
    ],
  },
  'muslim-luxury-photography-only': {
    slug: 'muslim-luxury-photography-only',
    photo: [
      'Full wedding & outdoor photography',
      'Photography only — lead by Bijoy',
      'Premium edited photographs (200)',
    ],
    video: PACKAGE_NO_VIDEO,
    delivery: PACKAGE_DEFAULT_DELIVERY,
  },
  'muslim-special-photography-only': {
    slug: 'muslim-special-photography-only',
    photo: [
      'Holud & wedding coverage',
      'Photography only',
      'Edited photographs',
    ],
    video: PACKAGE_NO_VIDEO,
    delivery: PACKAGE_DEFAULT_DELIVERY,
  },
  'outdoor-pre-post-premium': {
    slug: 'outdoor-pre-post-premium',
    photo: [
      'Premium photography for your pre-wedding / post-wedding outdoor shoot',
      'Premium photo editing',
    ],
    video: [
      'Premium cinematography with drone coverage',
      'Cinematic highlight film',
    ],
    delivery: [
      'Edited photographs also available as digital copies via a Google Drive link',
      'Film delivered as a Full HD digital copy',
    ],
  },
  'outdoor-pre-post-special': {
    slug: 'outdoor-pre-post-special',
    photo: [
      'Premium photography for your pre-wedding / post-wedding outdoor shoot',
      'Premium photo editing',
    ],
    video: [
      'Premium cinematography',
      'Cinematic highlight film',
    ],
    delivery: [
      'Edited photographs also available as digital copies via a Google Drive link',
      'Film delivered as a Full HD digital copy',
    ],
  },
};

export interface FounderProfile {
  name: string;
  role: string;
  initials: string;
  since: string;
  bio: string;
  specialty: string;
  image: string;
  imageAlt: string;
  facebookUrl: string;
  facebookLabel: string;
}

export const FOUNDERS: FounderProfile[] = [
  {
    name: 'Bijoy Pk Joy',
    role: 'Co-Founder',
    initials: 'BJ',
    since: 'Co-Founder · Est. 2016',
    specialty: 'Documentary Bridal Portraiture & Editorial Direction',
    bio: 'Rooted in Sreemangal since founding PK Photography in 2016, Bijoy leads visual storytelling with an unhurried documentary eye—finding fleeting glances, quiet family rituals, and timeless heirloom compositions.',
    image: MEDIA.portraitCouple,
    imageAlt: 'Bijoy Pk Joy, owner of PK Photography, holding a Nikon camera outdoors',
    facebookUrl: 'https://www.facebook.com/bijoy.pk.joy.2024',
    facebookLabel: 'Bijoy on Facebook',
  },
  {
    name: 'Bikash Pk Hridam',
    role: 'Director',
    initials: 'BH',
    since: 'Director · Visual Cinema',
    specialty: 'Wedding Cinematography, Color Grading & Sound Narrative',
    bio: 'Bikash shapes the cinematic language of PK Photography, blending atmospheric lighting, natural soundscapes, and lyrical editing so every wedding film feels like an intimate Bengali feature.',
    image: MEDIA.outdoorForest,
    imageAlt: 'Bikash Pk Hridam, owner of PK Photography, holding a camera on a gimbal outdoors',
    facebookUrl: 'https://www.facebook.com/bikash.pkhridam',
    facebookLabel: 'Bikash on Facebook',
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
    question: 'What is PK Photography?',
    answer:
      'PK Photography is a wedding photography and cinematography company based in Sreemangal, Bangladesh. Since 2016, our team has been documenting weddings, holud ceremonies, birthdays, anniversaries and corporate events — with one team for both photographs and films.',
  },
  {
    question: 'What is your approach to photography?',
    answer:
      'We mix candid and traditional coverage. We stay close without getting in the way, so the real laughter, tears and small unscripted moments are captured as they happen — alongside the family portraits and rituals you will want to keep forever.',
  },
  {
    question: 'Can we meet you before booking?',
    answer:
      'Yes, and we encourage it. Visit our office on College Road in Sreemangal, or talk to us by phone or Messenger — we will happily discuss your day, show you our work and help you choose the right package.',
  },
  {
    question: 'How far in advance should we book?',
    answer:
      'As early as you can. Wedding-season dates — especially Fridays and holidays — fill up quickly. Once your date is fixed, contact us so we can reserve the team for you.',
  },
  {
    question: 'How much do you charge?',
    answer:
      'Our charges depend on the package you choose, the size of the event and where it takes place. That is why every package on this site says “Contact for price” — call us at 01617-666229 and we will give you an exact quote for your day.',
  },
  {
    question: 'How long will it take to receive our photos and videos?',
    answer:
      'It depends on the size of the event and the package. Your delivery timeline is confirmed when you book, and everything is delivered digitally — via Google Drive or on your own pendrive.',
  },
  {
    question: 'Can we see samples of your work?',
    answer:
      'Of course. Visit our Facebook page, where our albums and wedding films are published regularly.',
  },
  {
    question: 'How does the booking process work?',
    answer:
      'Simple: tell us your date and venue, choose a package, and confirm with an advance payment. Then we plan the day together — timings, locations and the shots that matter most to you. You can start right now from the Book Us page.',
  },
  {
    question: 'What is your cancellation and rescheduling policy?',
    answer:
      'Life happens — rescheduling is free of charge, subject to our schedule and availability. If a booking has to be cancelled, the cancellation fee applies as agreed at the time of booking.',
  },
  {
    question: 'Do you offer any discounts?',
    answer:
      'From time to time we announce seasonal offers on our Facebook page. Tell us about your event and ask — we will always try to find a plan that fits your budget.',
  },
  {
    question: 'What equipment do you use?',
    answer:
      'We shoot with professional cameras, lenses and lighting, and our cinematography team works with gimbals and stabilisers for smooth film. We also carry backup equipment, so a technical problem never stops your coverage.',
  },
  {
    question: 'Do you travel for destination weddings?',
    answer:
      'Yes. Although we are based in Sreemangal, we cover events all over Bangladesh. Travel and accommodation for the team are arranged with you in advance, as agreed.',
  },
  {
    question: 'Can we request specific shots or poses?',
    answer:
      'Absolutely. Share your must-have list — family combinations, couple poses, special rituals — before the event, and we will make sure those frames are covered on the day.',
  },
  {
    question: 'Who holds the copyright of our photos?',
    answer:
      'You receive full digital copies of your photographs and films for your personal use and sharing. PK Photography holds the right to publish or unpublish event photos and films on our social media pages, as described in our package terms.',
  },
  {
    question: 'What happens if it rains on our day?',
    answer:
      'We shoot in all weather — rain often makes for beautiful, moody photographs. If the weather makes an outdoor session truly impossible, we will reschedule it with you, subject to our schedule.',
  },
  {
    question: 'Is there a minimum booking?',
    answer:
      'No strict minimum. From a small family holud at home to a thousand-guest wedding, tell us what you are planning and we will suggest the right coverage for it.',
  },
];
