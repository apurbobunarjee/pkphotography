import { ArrowRight, ExternalLink, Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandBoxLogo } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { BRAND, FOUNDERS, MEDIA, TEAM_MEMBERS } from '../data/brand';

export function AboutPage() {
  return (
    <div className="bg-white">
      {/* 1. Bangla Welcome Hero */}
      <section className="py-20 sm:py-24 px-6 bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="flex items-center gap-3 text-xs text-[#5F5F5A]">
              <span className="text-[#A97A1D] font-medium">EST. {BRAND.foundedYear}</span>
              <span aria-hidden="true">·</span>
              <span>{BRAND.city}</span>
            </div>

            <h1 className="font-bn text-3xl sm:text-5xl font-semibold text-[#141414] leading-[1.25]">
              PK Photography-তে স্বাগতম
            </h1>

            <p className="font-serif-en italic text-xl text-[#A97A1D]">
              “{BRAND.heroHeadline}”
            </p>

            <div className="space-y-4 text-[15px] sm:text-base text-[#5F5F5A] leading-relaxed">
              <p className="font-bn">
                ২০১৬ সালে চায়ের রাজধানী শ্রীমঙ্গলে যাত্রা শুরু করে{' '}
                <strong className="font-semibold text-[#141414]">পিকে ফটোগ্রাফি</strong>। আমাদের
                বিশ্বাস—বিবাহ শুধু একটি আনুষ্ঠানিকতা নয়, এটি দুটি পরিবার, অগণিত আবেগ এবং সারাজীবনের
                স্মৃতির এক অমূল্য অধ্যায়।
              </p>
              <p>
                Over the past decade, our photographers and cinematographers have documented hundreds
                of Sonaton, Muslim, and destination weddings across Sreemangal, Sylhet, Dhaka, and
                throughout Bangladesh. Every frame is crafted with documentary honesty, refined color
                grading, and deep respect for family tradition.
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-10 gap-y-4 border-t border-[#E3E3DD]">
              <div>
                <p className="font-serif-en text-2xl sm:text-3xl text-[#141414] tabular-nums">2016</p>
                <p className="text-xs text-[#5F5F5A]">Founded in Sreemangal</p>
              </div>
              <div>
                <p className="font-serif-en text-2xl sm:text-3xl text-[#141414] tabular-nums">650+</p>
                <p className="text-xs text-[#5F5F5A]">Weddings &amp; Stories</p>
              </div>
              <div>
                <p className="font-serif-en text-2xl sm:text-3xl text-[#141414] tabular-nums">64</p>
                <p className="text-xs text-[#5F5F5A]">Districts Covered</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative aspect-[4/3] overflow-hidden border border-[#E3E3DD] bg-[#141414]">
              <ResilientImage
                src={MEDIA.sreemangalTea}
                alt="PK Photography Sreemangal tea valley wedding story"
                className="w-full h-full object-cover"
              />
            </div>
            <p className="mt-3 text-xs text-[#5F5F5A] flex items-center justify-between">
              <span>Our Home — Sreemangal Tea Valley</span>
              <span className="font-bn">পিকে ফটোগ্রাফি</span>
            </p>
          </div>
        </div>
      </section>

      {/* 2. Founders / Owners Section (#founders) */}
      <section id="founders" className="py-20 sm:py-24 px-6 bg-white scroll-mt-20">
        <div className="max-w-[1160px] mx-auto">
          <div className="max-w-2xl mb-12 space-y-2">
            <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-medium">LEADERSHIP</p>
            <h2 className="font-serif-en text-3xl sm:text-4xl text-[#141414]">
              Meet the Founders
            </h2>
            <p className="text-sm sm:text-base text-[#5F5F5A]">
              The creative direction behind every photograph, wedding trailer, and heirloom album
              delivered by PK Photography.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {FOUNDERS.map((founder) => (
              <article
                key={founder.name}
                className="border border-[#E3E3DD] bg-white p-8 sm:p-10 flex flex-col justify-between space-y-6"
              >
                <div className="flex items-start gap-5">
                  <div className="w-20 h-20 shrink-0 bg-[#101010] border border-[#E9B949]/60 flex flex-col items-center justify-center text-white">
                    <span className="font-serif-en text-2xl tracking-wider text-[#E9B949]">
                      {founder.initials}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-[#A97A1D] font-medium">{founder.since}</p>
                    <h3 className="font-serif-en text-2xl text-[#141414]">{founder.name}</h3>
                    <p className="text-sm text-[#5F5F5A]">{founder.role}</p>
                  </div>
                </div>

                <p className="text-[15px] leading-relaxed text-[#5F5F5A]">{founder.bio}</p>

                <div className="pt-4 border-t border-[#E3E3DD] text-xs text-[#141414]">
                  <span className="text-[#5F5F5A]">Craft Focus: </span>
                  <span className="font-medium">{founder.specialty}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Creative Team Grid (3-in-a-row) */}
      <section className="py-20 sm:py-24 px-6 bg-[#F6F6F3] border-y border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto">
          <div className="max-w-2xl mb-12 space-y-2">
            <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-medium">THE STUDIO CREW</p>
            <h2 className="font-serif-en text-3xl sm:text-4xl text-[#141414]">Our Team</h2>
            <p className="text-sm sm:text-base text-[#5F5F5A]">
              Dedicated photographers, gimbal cinematographers, colorists, and album artisans working
              together seamlessly on your wedding days.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {TEAM_MEMBERS.map((member) => (
              <div
                key={member.name}
                className="bg-white border border-[#E3E3DD] p-6 flex items-center gap-4"
              >
                <div className="w-16 h-16 shrink-0 bg-[#F6F6F3] border border-[#E3E3DD] flex items-center justify-center">
                  <span className="font-serif-en text-lg font-medium text-[#141414]">
                    {member.initials}
                  </span>
                </div>
                <div className="min-w-0">
                  <h3 className="font-serif-en text-lg text-[#141414] truncate">{member.name}</h3>
                  <p className="text-xs text-[#A97A1D] font-medium">{member.role}</p>
                  <p className="text-xs text-[#5F5F5A] mt-1">{member.focus}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Career CTA Banner */}
      <section className="py-16 px-6 bg-[#101010] text-white">
        <div className="max-w-[1160px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs tracking-[0.2em] text-[#E9B949]">JOIN PK PHOTOGRAPHY</p>
            <h2 className="font-serif-en text-3xl text-white">Start your career with us</h2>
            <p className="text-sm text-white/70 max-w-xl">
              Passionate about wedding photography, cinematography, or post-production storytelling?
              We are always excited to meet creative talent across Bangladesh.
            </p>
          </div>
          <Link
            to="/career"
            className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#E9B949] text-[#141414] font-medium text-sm hover:bg-white transition-colors whitespace-nowrap shrink-0"
          >
            Apply Now
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* 5. Office Contact Card with Google Maps Link */}
      <section className="py-20 sm:py-24 px-6 bg-white">
        <div className="max-w-[1160px] mx-auto">
          <div className="border border-[#E3E3DD] bg-[#F6F6F3] p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-5">
              <div className="flex items-center gap-4">
                <BrandBoxLogo variant="light" size="sm" />
                <div>
                  <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-medium">
                    STUDIO HEADQUARTERS
                  </p>
                  <h2 className="font-serif-en text-2xl sm:text-3xl text-[#141414]">
                    Visit Our Sreemangal Office
                  </h2>
                </div>
              </div>

              <div className="space-y-3 text-sm sm:text-[15px] text-[#141414]">
                <p className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-[#A97A1D] shrink-0 mt-0.5" />
                  <span>{BRAND.officeAddress}</span>
                </p>
                <p className="flex items-center gap-3">
                  <Phone className="w-5 h-5 text-[#A97A1D] shrink-0" />
                  <a
                    href={BRAND.phoneHref}
                    className="hover:text-[#A97A1D] transition-colors font-medium tabular-nums"
                  >
                    {BRAND.phoneDisplay}
                  </a>
                </p>
                <p className="flex items-center gap-3">
                  <Mail className="w-5 h-5 text-[#A97A1D] shrink-0" />
                  <a
                    href={`mailto:${BRAND.email}`}
                    className="hover:text-[#A97A1D] transition-colors"
                  >
                    {BRAND.email}
                  </a>
                </p>
              </div>
            </div>

            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
              <a
                href={BRAND.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors whitespace-nowrap"
              >
                Open in Google Maps
                <ExternalLink className="w-4 h-4" />
              </a>
              <Link
                to="/book"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-white border border-[#141414] text-[#141414] text-sm font-medium hover:border-[#A97A1D] hover:text-[#A97A1D] transition-colors whitespace-nowrap"
              >
                Schedule a Consultation
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
