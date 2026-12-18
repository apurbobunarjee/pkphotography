import { ChevronDown, Phone } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BRAND, WHY_US_FAQS } from '../data/brand';

const PILLARS = [
  {
    index: '01',
    title: 'Emotion-First Documentary Craft',
    body: 'Instead of interrupting rituals for stiff poses, our photographers blend quietly into your family so genuine tears, laughter, and blessings stay untouched.',
  },
  {
    index: '02',
    title: 'Redundant Pro Gear & Safe Backups',
    body: 'Every event is captured on dual-card cameras and backed up immediately across studio RAID drives and cloud archives before editing begins.',
  },
  {
    index: '03',
    title: 'Rooted in Sreemangal, Trusted Nationwide',
    body: 'Since 2016, families across Moulvibazar, Sylhet, Dhaka, and Chattogram have trusted PK Photography for punctual delivery and transparent pricing.',
  },
];

export function WhyUsPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="bg-white">
      {/* Header */}
      <section className="py-16 sm:py-20 px-6 bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto space-y-4">
          <p className="text-xs tracking-[0.22em] text-[#A97A1D] font-semibold">
            WHY PK PHOTOGRAPHY
          </p>
          <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414] max-w-2xl">
            Why Couples Trust Us With Their Most Meaningful Days
          </h1>
          <p className="text-sm sm:text-base text-[#5F5F5A] max-w-2xl">
            Clear policies, dependable delivery timelines, and a decade of Bangladeshi wedding
            storytelling experience—so you can stay completely present in your celebration.
          </p>
        </div>
      </section>

      {/* 3 Craft Pillars */}
      <section className="py-16 sm:py-20 px-6 border-b border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
          {PILLARS.map((pillar) => (
            <div key={pillar.index} className="space-y-3">
              <p className="font-serif-en text-2xl text-[#A97A1D] tabular-nums">{pillar.index}.</p>
              <h2 className="font-serif-en text-xl sm:text-2xl text-[#141414]">{pillar.title}</h2>
              <p className="text-sm leading-relaxed text-[#5F5F5A]">{pillar.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive FAQ Accordion with Gold Chevrons */}
      <section className="py-16 sm:py-24 px-6">
        <div className="max-w-3xl mx-auto space-y-10">
          <div className="space-y-2">
            <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">
              FREQUENTLY ASKED QUESTIONS
            </p>
            <h2 className="font-serif-en text-3xl sm:text-4xl text-[#141414]">
              Booking, Payment, Delivery &amp; Policies
            </h2>
          </div>

          <div className="divide-y divide-[#E3E3DD] border-y border-[#E3E3DD]">
            {WHY_US_FAQS.map((faq, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-6 flex items-center justify-between gap-6 text-left cursor-pointer group"
                  >
                    <span className="font-serif-en text-lg sm:text-xl text-[#141414] group-hover:text-[#A97A1D] transition-colors">
                      {faq.question}
                    </span>
                    <ChevronDown
                      className={`w-5 h-5 shrink-0 text-[#E9B949] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#A97A1D]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-6 pr-8 text-[15px] leading-relaxed text-[#5F5F5A]">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Direct Call / Book Strip */}
          <div className="bg-[#101010] text-white p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1">
              <h3 className="font-serif-en text-2xl">Still have a question?</h3>
              <p className="text-sm text-white/70">
                Speak directly with our Sreemangal booking desk.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={BRAND.phoneHref}
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#E9B949] text-[#141414] text-sm font-semibold hover:bg-white transition-colors tabular-nums"
              >
                <Phone className="w-4 h-4" />
                {BRAND.phoneDisplay}
              </a>
              <Link
                to="/book"
                className="px-5 py-3 border border-white/30 text-white text-sm font-medium hover:border-[#E9B949] hover:text-[#E9B949] transition-colors"
              >
                Book Us
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
