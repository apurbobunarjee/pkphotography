export interface ExifMetadata {
  camera?: string;
  lens?: string;
  aperture?: string;
  shutter?: string;
  iso?: string;
  [key: string]: string | undefined;
}

export interface CmsCategory {
  id: number;
  name: string;
  nameBn: string;
  slug: string;
  parentId: number | null;
  type: 'photo' | 'film';
  description: string;
  sortOrder: number;
  isActive: boolean;
  albumCount?: number;
  createdAt?: string;
}

export interface CmsMediaItem {
  id: number;
  albumId: number | null;
  type: 'image' | 'video' | 'audio';
  originalFilename: string;
  thumbUrl: string;
  mediumUrl: string;
  largeUrl: string;
  videoEmbedUrl: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  altText: string;
  title: string;
  description: string;
  exif: ExifMetadata | null;
  isWatermarked: boolean;
  sortOrder: number;
  createdAt?: string;
}

export interface CmsAlbumSummaryRef {
  id: number;
  title: string;
  titleBn?: string;
  slug: string;
  categoryName?: string;
}

export interface CmsAlbum {
  id: number;
  title: string;
  titleBn: string;
  slug: string;
  parentAlbumId: number | null;
  parentAlbum?: CmsAlbumSummaryRef | null;
  subAlbums?: CmsAlbum[];
  subAlbumCount?: number;
  categoryId: number | null;
  categoryName: string;
  categoryNameBn?: string;
  categorySlug: string;
  categoryType: 'photo' | 'film';
  coverImageId: number | null;
  coverThumbUrl: string;
  coverMediumUrl: string;
  coverLargeUrl: string;
  eventDate: string;
  location: string;
  description: string;
  isFeatured: boolean;
  isPublished: boolean;
  sortOrder: number;
  viewCount: number;
  mediaCount: number;
  previewMedia?: CmsMediaItem[];
  mediaItems?: CmsMediaItem[];
  createdAt?: string;
}

export interface CmsHeroSlide {
  id: number;
  mediaItemId: number | null;
  imageUrl: string;
  subtitle: string;
  title: string;
  ctaText: string;
  ctaLink: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
}

export type WatermarkPosition = 'bottom-right' | 'bottom-left' | 'center' | 'top-right';

export interface CmsWatermarkSettings {
  enabled: boolean;
  mode: 'text' | 'logo';
  text: string;
  logoUrl: string;
  position: WatermarkPosition;
  opacity: number;
}

export type ProofingDownloadPermission = 'none' | 'low_res_watermarked' | 'full_res_zip';
export type ProofingSelectionStatus = 'open' | 'submitted' | 'locked';
export type ProofingExpiryStatus = 'Active' | 'Expiring Soon' | 'Expired' | 'Archived';

export interface ProofingComment {
  id: number;
  authorType: 'client' | 'admin';
  authorName: string;
  commentText: string;
  isResolved: boolean;
  createdAt: string;
}

export interface AdminProofingGallery {
  id: number;
  albumId: number;
  albumTitle: string;
  albumTitleBn: string;
  albumSlug?: string;
  albumLocation?: string;
  albumDate?: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  accessSlug: string;
  downloadPermission: ProofingDownloadPermission;
  paymentCleared: boolean;
  selectionLimit: number | null;
  selectionStatus: ProofingSelectionStatus;
  expiresAt: string | null;
  isArchived: boolean;
  isExpired: boolean;
  daysRemaining?: number | null;
  expiryStatus: ProofingExpiryStatus;
  totalPhotos?: number;
  selectedCount?: number;
  favoriteCount?: number;
  totalComments?: number;
  unresolvedComments?: number;
  createdAt?: string;
}

export interface AdminProofingPhoto {
  id: number;
  originalFilename: string;
  title: string;
  thumbUrl: string;
  mediumUrl: string;
  largeUrl: string;
  isFavorite: boolean;
  isSelected: boolean;
  comments: ProofingComment[];
}

export interface ClientGalleryMeta {
  accessSlug: string;
  clientName: string;
  albumTitle: string;
  albumTitleBn: string;
  eventDate: string;
  location: string;
  isExpired: boolean;
  isArchived: boolean;
  daysRemaining: number | null;
  expiredMessageEn: string | null;
  expiredMessageBn: string | null;
}

export interface ClientGallerySession {
  id: number;
  clientName: string;
  albumTitle: string;
  albumTitleBn: string;
  location: string;
  eventDate: string;
  accessSlug: string;
  downloadPermission: ProofingDownloadPermission;
  paymentCleared: boolean;
  canDownloadFullZip: boolean;
  canDownloadSingle: boolean;
  selectionLimit: number | null;
  selectionStatus: ProofingSelectionStatus;
  expiresAt: string | null;
  daysRemaining: number | null;
}

export interface ClientProofingPhoto {
  id: number;
  type: 'image' | 'video';
  originalFilename: string;
  title: string;
  altText: string;
  thumbUrl: string;
  viewUrl: string;
  videoEmbedUrl: string | null;
  isFavorite: boolean;
  isSelected: boolean;
  comments: ProofingComment[];
}

export interface CmsPackage {
  id: number;
  slug: string;
  category: 'wedding' | 'outdoor' | 'custom' | string;
  subCategory: string;
  title: string;
  titleBn: string;
  subtitle: string;
  tier: string;
  priceDisplay: string;
  priceNumeric: number;
  priceBdt: number;
  currency: string;
  teamSummary: string;
  duration: string;
  coverageHours: string;
  highlights: string[];
  deliverables: string[];
  features: string[];
  isFeatured: boolean;
  isPopular: boolean;
  isActive: boolean;
  coverImageUrl?: string;
  sortOrder: number;
}

export interface CmsPackageAddon {
  id: number;
  name: string;
  nameBn: string;
  description: string;
  priceBdt: number;
  isActive: boolean;
  sortOrder: number;
}

export interface CmsPackageTab {
  id: number;
  category: 'wedding' | 'outdoor';
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  packageCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface BlockedDateRecord {
  id: number;
  eventDate: string;
  bookingId: number | null;
  reason: 'booked' | 'manual_block' | 'holiday' | string;
  note: string;
  clientName: string | null;
  bookingCode: string | null;
}

export type AdminBookingStatus = 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface BookingAddonSnapshot {
  id: number;
  name: string;
  nameBn?: string;
  priceBdt: number;
}

export interface AdminBookingRecord {
  id: number;
  bookingCode: string;
  inquiryMode: 'book' | 'inquire' | string;
  shootTypes: string[];
  eventDate: string;
  packageId: number | null;
  packageInterest: string;
  addons: BookingAddonSnapshot[];
  budgetRange: string;
  budgetBdt: number | null;
  totalAmountBdt: number;
  advanceAmountBdt: number;
  dueAmountBdt: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid' | string;
  clientName: string;
  phone: string;
  email: string;
  venue: string;
  notes: string;
  adminNotes: string;
  status: AdminBookingStatus;
  invoiceNumber: string | null;
  invoiceIssuedAt?: string | null;
  invoiceEmailedAt: string | null;
  invoiceEmailStatus: 'sent' | 'logged_preview' | 'failed' | string | null;
  discountBdt?: number;
  createdAt: string;
}

export interface ContractTermPair {
  en: string;
  bn: string;
}

export type AdminCareerStatus = 'New' | 'Shortlisted' | 'Interviewed' | 'Hired' | 'Rejected';

export interface AdminCareerRecord {
  id: number;
  roles: string[];
  applicantName: string;
  phone: string;
  email: string;
  city: string;
  experienceYears: string;
  portfolioUrl: string;
  gearSummary: string;
  coverNote: string;
  adminNotes: string;
  status: AdminCareerStatus;
  createdAt: string;
}

export type StoreProductType =
  | 'framed_print'
  | 'canvas'
  | 'digital_download'
  | 'album_box';

export interface StoreProductVariant {
  label: string;
  priceDeltaBdt: number;
}

export interface StoreProduct {
  id: number;
  mediaItemId: number | null;
  title: string;
  titleBn: string;
  slug: string;
  description: string;
  productType: StoreProductType;
  priceBdt: number;
  priceUsd: number | null;
  variants: StoreProductVariant[];
  stockQty: number | null;
  imageUrl: string;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
}

export interface StoreCoupon {
  id: number;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed_bdt';
  discountValue: number;
  minOrderBdt: number;
  maxUses: number | null;
  usedCount: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt?: string;
}

export type PaymentGatewayKey =
  | 'sslcommerz'
  | 'bkash'
  | 'nagad'
  | 'stripe'
  | 'paypal';

export interface PublicPaymentMethod {
  gatewayKey: PaymentGatewayKey;
  displayName: string;
  region: 'bangladesh' | 'international';
  mode: 'live' | 'sandbox_preview';
}

export interface AdminPaymentGateway {
  id?: number;
  gatewayKey: PaymentGatewayKey;
  displayName: string;
  region: 'bangladesh' | 'international';
  isEnabled: boolean;
  isSandbox: boolean;
  hasEnvCredentials: boolean;
  requiredEnvVars: string[];
  effectiveMode: 'live' | 'sandbox_preview';
}

export type StoreOrderStatus =
  | 'New'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export type StorePaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface StoreOrderItem {
  id: number;
  productId: number | null;
  title: string;
  productType: StoreProductType | string;
  variantLabel: string;
  unitPriceBdt: number;
  quantity: number;
  lineTotalBdt: number;
  imageUrl: string;
  downloadUrl: string | null;
}

export interface StoreOrder {
  id: number;
  orderCode: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  subtotalBdt: number;
  discountBdt: number;
  shippingBdt: number;
  totalBdt: number;
  couponCode: string | null;
  currency: 'BDT' | 'USD' | string;
  paymentMethod: PaymentGatewayKey | string;
  paymentStatus: StorePaymentStatus | string;
  orderStatus: StoreOrderStatus | string;
  gatewayTxId: string | null;
  accessToken?: string;
  canSandboxPay: boolean;
  createdAt: string;
  items: StoreOrderItem[];
}

export interface BlogPostRecord {
  id: number;
  title: string;
  titleBn: string;
  slug: string;
  excerpt: string;
  contentHtml: string;
  coverImageUrl: string;
  authorName: string;
  tags: string[];
  metaTitle: string;
  metaDescription: string;
  ogImageUrl: string;
  isPublished: boolean;
  publishedAt: string | null;
  viewCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SeoMetaRecord {
  id: number;
  pagePath: string;
  metaTitle: string;
  metaDescription: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  twitterCardType: 'summary_large_image' | 'summary' | string;
  updatedAt: string;
}

export interface RedirectRecord {
  id: number;
  fromPath: string;
  toPath: string;
  statusCode: 301 | 302;
  hitCount: number;
  isActive: boolean;
  createdAt: string;
}

export type SiteSettingsMap = Record<string, string>;

export interface AdminUserRecord {
  id: number;
  name: string;
  email: string;
  role: 'super_admin' | 'editor' | 'client' | string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt?: string;
}

export interface StudioNotificationItem {
  id: number;
  eventType: 'new_booking' | 'proofing_submitted' | 'new_order' | 'new_career' | string;
  title: string;
  message: string;
  channel: string;
  status: string;
  isRead: boolean;
  createdAt: string;
}

export interface AdminAnalyticsPayload {
  dbMode: string;
  kpis: {
    publishedAlbums: number;
    pendingBookings: number;
    thisMonthRevenueBdt: number;
    totalClientGalleries: number;
    unreadNotifications: number;
    totalOrders: number;
    publishedJournalPosts: number;
  };
  monthlySeries: Array<{
    key: string;
    label: string;
    bookingRevenueBdt: number;
    storeRevenueBdt: number;
    totalRevenueBdt: number;
    bookingsCount: number;
    ordersCount: number;
  }>;
  topAlbums: Array<{
    id: number;
    title: string;
    shortTitle: string;
    slug: string;
    views: number;
    location: string;
  }>;
}

export interface OrphanScanResult {
  ok: boolean;
  dryRun: boolean;
  totalScannedFiles: number;
  orphanCount: number;
  reclaimedBytes: number;
  orphans: Array<{ relativePath: string; sizeBytes: number }>;
}

export type TeamGroupType = 'founder' | 'member';

export interface TeamMemberRecord {
  id: number;
  name: string;
  role: string;
  groupType: TeamGroupType;
  photoUrl: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  bio: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type ContentBlockType = 'text' | 'textarea' | 'image' | 'video' | 'audio' | 'url';

export interface ContentBlockRecord {
  id: number;
  key: string;
  page: string;
  section: string;
  label: string;
  valueEn: string;
  valueBn: string;
  type: ContentBlockType;
  sortOrder: number;
  updatedAt: string;
}

export type ContentBlockMap = Record<string, { valueEn: string; valueBn: string; type: string }>;

export interface FaqItemRecord {
  id: number;
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
  sortOrder: number;
}

export interface AdminFaqItemRecord extends FaqItemRecord {
  resolvedAnswerEn: string;
  resolvedAnswerBn: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FaqPackageToken {
  token: string;
  label: string;
  currentValue: string;
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface PublicReviewRecord {
  id: number;
  name: string;
  rating: number;
  review_text: string;
  event_type: string;
  is_featured: boolean;
  created_at: string;
  approved_at: string | null;
}

export interface AdminReviewRecord extends PublicReviewRecord {
  contact: string | null;
  status: ReviewStatus;
}

export interface AdminReviewCounts {
  pending: number;
  approved: number;
  rejected: number;
  all: number;
}

