import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { PublicLayout } from './components/PublicLayout';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { SiteSettingsProvider } from './context/SiteSettingsContext';
import { AboutPage } from './pages/AboutPage';
import { AdminBookingsPage } from './pages/AdminBookingsPage';
import { AdminCareersPage } from './pages/AdminCareersPage';
import { AdminContentPage } from './pages/AdminContentPage';
import { AdminContractPage } from './pages/AdminContractPage';
import { AdminLayout, AdminOverviewPage } from './pages/AdminDashboard';
import { AdminFaqPage } from './pages/AdminFaqPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminPackagesPage } from './pages/AdminPackagesPage';
import { AdminPortfolioPage } from './pages/AdminPortfolioPage';
import { AdminProofingPage, AdminProofingReviewPage } from './pages/AdminProofingPage';
import { AdminReviewsPage } from './pages/AdminReviewsPage';
import { AdminSeoBlogPage } from './pages/AdminSeoBlogPage';
import { AdminSettingsUsersPage } from './pages/AdminSettingsUsersPage';
import { AdminStorePage } from './pages/AdminStorePage';
import { AdminTeamPage } from './pages/AdminTeamPage';
import { BookPage } from './pages/BookPage';
import { CareerPage } from './pages/CareerPage';
import { ClientGalleryPage } from './pages/ClientGalleryPage';
import { HomePage } from './pages/HomePage';
import { JournalPage, JournalPostPage } from './pages/JournalPage';
import { NotFoundPage } from './pages/NotFoundPage';
import {
  OutdoorPackagesPage,
  PackagesPage,
  WeddingPackagesPage,
} from './pages/PackagesPage';
import { StoriesPage } from './pages/PortfolioPages';
import { CheckoutPage, OrderConfirmationPage, StorePage } from './pages/StorePage';
import { StoryDetailPage } from './pages/StoryDetailPage';
import { WhyUsPage } from './pages/WhyUsPage';

export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <SiteSettingsProvider>
            <Routes>
              {/* Public Website Routes */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/story/:slug" element={<StoryDetailPage />} />
                <Route path="/story/:slug/:subSlug" element={<StoryDetailPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/packages" element={<PackagesPage />} />
                <Route path="/packages/wedding" element={<WeddingPackagesPage />} />
                <Route path="/packages/outdoor" element={<OutdoorPackagesPage />} />
                <Route path="/portfolio" element={<StoriesPage />} />
                <Route path="/stories" element={<StoriesPage />} />
                <Route path="/store" element={<StorePage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/order/:orderCode" element={<OrderConfirmationPage />} />
                <Route path="/journal" element={<JournalPage />} />
                <Route path="/journal/:slug" element={<JournalPostPage />} />
                <Route path="/book" element={<BookPage />} />
                <Route path="/why-us" element={<WhyUsPage />} />
                <Route path="/career" element={<CareerPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              {/* Admin Auth & Protected Dashboard */}
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="bookings" element={<AdminBookingsPage />} />
                <Route path="bookings/:id/contract" element={<AdminContractPage />} />
                <Route path="careers" element={<AdminCareersPage />} />
                <Route path="packages" element={<AdminPackagesPage />} />
                <Route path="settings" element={<AdminSettingsUsersPage />} />
                <Route path="portfolio" element={<AdminPortfolioPage />} />
                <Route path="team" element={<AdminTeamPage />} />
                <Route path="proofing" element={<AdminProofingPage />} />
                <Route path="proofing/:id" element={<AdminProofingReviewPage />} />
                <Route path="store" element={<AdminStorePage />} />
                <Route path="content" element={<AdminContentPage />} />
                <Route path="faqs" element={<AdminFaqPage />} />
                <Route path="reviews" element={<AdminReviewsPage />} />
                <Route path="blog" element={<AdminSeoBlogPage />} />
                <Route path="seo" element={<AdminSeoBlogPage />} />
              </Route>

              {/* Client Private Proofing Gallery */}
              <Route path="/client/:slug" element={<ClientGalleryPage />} />
            </Routes>
          </SiteSettingsProvider>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  );
}

